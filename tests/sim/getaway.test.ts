import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { initSimulation, NEUTRAL_INPUT, newSave, type Incident, type Snapshot } from '../../src/sim';
import { BRAKE, disposeSims, driven, driveTo, goTo, hold, last, newSim, pressInteract, THROTTLE } from './helpers';
import { acceptGetaway, collectCrew, GETAWAY, getawayStreet, KERB, NORTH, SECOND, SOUTH, street } from './scenarios';

beforeAll(async () => {
  await initSimulation();
});
afterEach(disposeSims);

const kinds = (incidents: readonly Incident[]) => incidents.map((i) => i.kind);

/** Hold still until the Job ends or time runs out. */
function waitForOutcome(sim: ReturnType<typeof getawayStreet>, seconds: number): Snapshot {
  for (let i = 0; i < seconds * SECOND && sim.snapshot().job; i++) sim.tick(NEUTRAL_INPUT);
  return sim.snapshot();
}

describe('Job offers', () => {
  it('are shown as markers, and accepting one starts it with an objective on screen', () => {
    const sim = getawayStreet();
    const before = sim.snapshot();
    expect(before.jobOffers).toHaveLength(1);
    expect(before.jobOffers[0]).toMatchObject({ kind: 'getaway', marker: GETAWAY.marker, payout: 500 });
    expect(before.job).toBeNull();
    sim.drainIncidents();
    acceptGetaway(sim);
    const started = sim.snapshot();
    expect(started.job).toMatchObject({ kind: 'getaway', stage: 'collect-crew', payout: 500 });
    expect(started.job?.objective).toMatchObject({ kind: 'collect-crew', at: GETAWAY.pickup });
    // Busy: no other Job can be taken, and the marker is gone.
    expect(started.jobOffers).toEqual([]);
    expect(kinds(sim.drainIncidents())).toContain('job-started');
  });

  it('vary in place and pay by seed on Brine Key', () => {
    const offers = [1, 2, 3].map((seed) => newSim({ seed, layout: undefined }).snapshot().jobOffers);
    offers.forEach((list) => {
      expect(list.length).toBeGreaterThanOrEqual(2);
      list.forEach((o) => {
        expect(o.payout).toBeGreaterThan(0);
        const work = o.kind === 'getaway' ? o.pickup : o.target.position;
        expect(Math.hypot(work.x - o.dropOff.x, work.z - o.dropOff.z)).toBeGreaterThan(300);
      });
    });
    const firstMarkers = offers.map((list) => `${list[0]!.marker.x.toFixed(1)},${list[0]!.marker.z.toFixed(1)}`);
    expect(new Set(firstMarkers).size).toBe(3);
  });
});

describe('accepting a Job', () => {
  it('on foot at a marker beside a parked car takes the Job, not the car', () => {
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: -3, z: 0 }, heading: NORTH },
      population: { ambient: false },
      jobs: [{ ...GETAWAY, marker: { x: 7.6, z: 22 } }],
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    pressInteract(sim);
    goTo(sim, KERB + 1.2, 22, 0.6);
    expect(sim.snapshot().interaction).toMatchObject({ kind: 'accept-job' });
    sim.drainIncidents();
    const after = pressInteract(sim);
    expect(after.protagonist.mode).toBe('on-foot');
    expect(after.job?.stage).toBe('collect-crew');
    expect(kinds(sim.drainIncidents())).toEqual(['job-started']);
  });

  it('left unfinished at the end of the Night fails, so every start has an ending', () => {
    const sim = getawayStreet();
    acceptGetaway(sim);
    const { incidents } = sim.endNight();
    expect(incidents.find((i) => i.kind === 'job-failed')).toMatchObject({ reason: 'dawn' });
  });
});

describe('a Getaway', () => {
  it('needs a car with room for the crew', () => {
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: -3, z: 0 }, heading: NORTH },
      startingVehicle: { type: 'scooter', colour: 'red' },
      population: { ambient: false },
      jobs: [GETAWAY],
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    acceptGetaway(sim);
    driveTo(sim, GETAWAY.pickup.x, GETAWAY.pickup.z);
    hold(sim, NEUTRAL_INPUT, 3 * SECOND);
    expect(sim.snapshot().job).toMatchObject({ stage: 'collect-crew', objective: { kind: 'need-car' } });
  });

  it('sets off an alarm when the crew get in: Heat, and a caller describing her car', () => {
    const sim = getawayStreet();
    acceptGetaway(sim);
    sim.drainIncidents();
    collectCrew(sim);
    const s = sim.snapshot();
    expect(s.heat.value).toBeGreaterThan(0);
    expect(s.job?.vehicleId).toBe(driven(s).id);
    expect(s.reports.some((r) => r.witness.kind === 'caller' && r.colour?.value === 'teal' && !r.stale)).toBe(true);
    expect(kinds(sim.drainIncidents())).toContain('crew-collected');
  });

  it('pays the payout plus the clean-work bonus at the drop-off once Heat has cooled', () => {
    const sim = getawayStreet({ money: 100 });
    acceptGetaway(sim);
    collectCrew(sim);
    sim.drainIncidents();
    // Hot from the alarm: the crew won't get out at the drop-off until Heat has cooled.
    expect(sim.snapshot().job?.objective).toMatchObject({ kind: 'lose-heat', at: GETAWAY.dropOff });
    const arrived = driveTo(sim, GETAWAY.dropOff.x, GETAWAY.dropOff.z);
    // Still hot on arrival: the crew won't get out with sirens about.
    expect(arrived.heat.value).toBeGreaterThan(0);
    hold(sim, NEUTRAL_INPUT, SECOND);
    expect(sim.snapshot().job?.objective.kind).toBe('lose-heat');
    const done = waitForOutcome(sim, 60);
    expect(done.heat.value).toBe(0);
    expect(done.job).toBeNull();
    // No Witnesses and no Heat beyond the alarm: both bonuses, 20% each.
    expect(done.money).toBe(100 + 500 + 200);
    expect(done.lastJobResult).toMatchObject({ outcome: 'completed', payout: 500, bonus: 200 });
    const completed = sim.drainIncidents().find((i) => i.kind === 'job-completed');
    expect(completed).toMatchObject({ kind: 'job-completed', jobKind: 'getaway', payout: 500, bonus: 200 });
  });

  it('fails when she is arrested mid-Job, and the Night goes on', () => {
    // She takes the Job right where she starts, then steals the van in front of a Witness with
    // police closing in from both ends of the street (the arrest set-up from the Heat tests).
    const sim = newSim({
      save: { ...newSave(), money: 1000 },
      layout: street(),
      spawn: { position: { x: -3, z: 0 }, heading: NORTH },
      population: {
        ambient: false,
        pedestrians: [{ x: 7.6, z: 24 }],
        police: [
          { position: { x: 3, z: 120 }, heading: SOUTH },
          { position: { x: -3, z: -90 }, heading: NORTH },
        ],
      },
      jobs: [{ ...GETAWAY, marker: { x: -7.6, z: 2 } }],
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    expect(sim.snapshot().interaction).toMatchObject({ kind: 'accept-job' });
    pressInteract(sim);
    expect(sim.snapshot().job?.stage).toBe('collect-crew');
    pressInteract(sim);
    goTo(sim, KERB - 2.2, 20, 0.8);
    pressInteract(sim);
    sim.drainIncidents();
    const after = waitForOutcome(sim, 60);
    expect(after.job).toBeNull();
    expect(after.money).toBe(750);
    expect(after.lastJobResult).toMatchObject({ outcome: 'failed', reason: 'arrested' });
    expect(kinds(sim.drainIncidents())).toEqual(expect.arrayContaining(['arrest', 'job-failed']));
    // The Night continues.
    sim.tick(NEUTRAL_INPUT);
    expect(sim.snapshot().tick).toBe(after.tick + 1);
  });

  it('fails when the crew car is wrecked, and the crew scattering raises Heat', () => {
    const sim = getawayStreet({
      obstacles: [{ kind: 'wall', centre: { x: 0, y: 1.5, z: 175 }, halfExtents: { x: 30, y: 1.5, z: 0.5 }, yaw: 0 }],
    });
    acceptGetaway(sim);
    collectCrew(sim);
    sim.drainIncidents();
    for (let i = 0; i < 12 && sim.snapshot().job; i++) {
      hold(sim, BRAKE, 3 * SECOND);
      hold(sim, THROTTLE, 3 * SECOND);
    }
    const s = sim.snapshot();
    expect(driven(s).stalled).toBe(true);
    expect(s.job).toBeNull();
    expect(s.lastJobResult).toMatchObject({ outcome: 'failed', reason: 'wrecked' });
    expect(s.heat.value).toBeGreaterThan(0);
    expect(kinds(sim.drainIncidents())).toContain('job-failed');
  });

  it('offers new Jobs again a while after one ends', () => {
    const sim = getawayStreet();
    acceptGetaway(sim);
    collectCrew(sim);
    driveTo(sim, GETAWAY.dropOff.x, GETAWAY.dropOff.z);
    waitForOutcome(sim, 60);
    expect(sim.snapshot().jobOffers).toEqual([]);
    const later = last(hold(sim, NEUTRAL_INPUT, 35 * SECOND));
    expect(later.jobOffers.length).toBeGreaterThan(0);
  });
});
