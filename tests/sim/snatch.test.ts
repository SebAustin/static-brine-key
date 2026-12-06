import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { initSimulation, NEUTRAL_INPUT, newSave, type Incident, type Snapshot, type Simulation } from '../../src/sim';
import { BRAKE, disposeSims, driven, driveTo, goTo, hold, newSim, pressInteract, THROTTLE, FULL_ISLAND } from './helpers';
import { KERB, NORTH, SECOND, SNATCH, snatchStreet, SOUTH, street, takeTarget } from './scenarios';

beforeAll(async () => {
  await initSimulation();
});
afterEach(disposeSims);

const kinds = (incidents: readonly Incident[]) => incidents.map((i) => i.kind);

function waitForOutcome(sim: Simulation, seconds: number): Snapshot {
  for (let i = 0; i < seconds * SECOND && sim.snapshot().job; i++) sim.tick(NEUTRAL_INPUT);
  return sim.snapshot();
}

describe('a Snatch', () => {
  it('parks a marked car when accepted, and keeps the drop-off hidden until she has it', () => {
    const sim = snatchStreet();
    driveTo(sim, -3, SNATCH.marker.z);
    pressInteract(sim);
    const s = sim.snapshot();
    expect(s.job).toMatchObject({ kind: 'snatch', stage: 'take-target' });
    expect(s.job?.objective).toMatchObject({ kind: 'take-target', type: 'muscle', colour: 'red' });
    const target = s.vehicles.find((v) => v.id === s.job?.vehicleId);
    expect(target).toMatchObject({ type: 'muscle', colour: 'red', driver: null, taken: false });
    expect(Math.hypot(target!.position.x - SNATCH.target.position.x, target!.position.z - SNATCH.target.position.z)).toBeLessThan(1);
    expect(s.job?.objective.at).not.toEqual(SNATCH.dropOff);
  });

  it('taken unseen and delivered, pays in full with the whole bonus', () => {
    const sim = snatchStreet({ money: 100 });
    takeTarget(sim);
    const taken = sim.snapshot();
    expect(taken.job).toMatchObject({ stage: 'deliver', objective: { kind: 'reach-drop-off', at: SNATCH.dropOff } });
    expect(taken.reports).toEqual([]);
    sim.drainIncidents();
    driveTo(sim, SNATCH.dropOff.x, SNATCH.dropOff.z);
    const done = waitForOutcome(sim, 30);
    expect(done.job).toBeNull();
    expect(done.lastJobResult).toMatchObject({ outcome: 'completed', kind: 'snatch', payout: 500, bonus: 200 });
    expect(done.money).toBe(100 + 700);
    expect(sim.drainIncidents().find((i) => i.kind === 'job-completed')).toMatchObject({ jobKind: 'snatch', payout: 500, bonus: 200 });
  });

  it('taken in front of a Witness, produces Reports and Heat and pays less', () => {
    const sim = snatchStreet({ money: 100, population: { pedestrians: [{ x: 7.6, z: SNATCH.target.position.z + 4 }] } });
    takeTarget(sim);
    const taken = sim.snapshot();
    expect(taken.reports.length).toBeGreaterThan(0);
    expect(taken.reports.some((r) => r.vehicleType?.value === 'muscle')).toBe(true);
    expect(taken.heat.value).toBeGreaterThan(0);
    driveTo(sim, SNATCH.dropOff.x, SNATCH.dropOff.z);
    // Hot from the take: the buyer waits for the Heat to cool.
    const done = waitForOutcome(sim, 60);
    expect(done.job).toBeNull();
    const result = done.lastJobResult!;
    expect(result.outcome).toBe('completed');
    expect(result.payout).toBeLessThan(500);
    // No bonus share for an unseen take; Heat stayed low, so the other share is paid.
    expect(result.bonus).toBe(100);
    expect(done.money).toBeLessThan(100 + 700);
  });

  it('fails if the marked car is wrecked', () => {
    const sim = snatchStreet({
      obstacles: [{ kind: 'wall', centre: { x: 0, y: 1.5, z: 150 }, halfExtents: { x: 30, y: 1.5, z: 0.5 }, yaw: 0 }],
    });
    takeTarget(sim);
    sim.drainIncidents();
    for (let i = 0; i < 12 && sim.snapshot().job; i++) {
      hold(sim, BRAKE, 3 * SECOND);
      hold(sim, THROTTLE, 3 * SECOND);
    }
    const s = sim.snapshot();
    expect(driven(s).stalled).toBe(true);
    expect(s.lastJobResult).toMatchObject({ outcome: 'failed', kind: 'snatch', reason: 'wrecked' });
    expect(kinds(sim.drainIncidents())).toContain('job-failed');
  });
});

describe('a Snatch, at the edges', () => {
  it('waits to park the marked car until its spot is clear of her', () => {
    // The marker sits right beside the target's kerb spot, and she accepts on foot standing on it.
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: -3, z: 100 }, heading: NORTH },
      population: { ambient: false },
      jobs: [{ ...SNATCH, marker: { x: 7.6, z: 118 } }],
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    pressInteract(sim);
    goTo(sim, SNATCH.target.position.x + 0.2, SNATCH.target.position.z, 0.6);
    pressInteract(sim);
    const waiting = sim.snapshot();
    expect(waiting.job?.stage).toBe('take-target');
    expect(waiting.job?.vehicleId).toBeNull();
    goTo(sim, 8, 106, 0.6);
    hold(sim, NEUTRAL_INPUT, SECOND / 2);
    const parked = sim.snapshot();
    expect(parked.vehicles.find((v) => v.id === parked.job?.vehicleId)).toMatchObject({ type: 'muscle', colour: 'red' });
  });

  it('clears away the marked car if she is arrested before taking it', () => {
    // She takes the Snatch where she starts, then steals the van in front of a Witness with police
    // closing in from both ends (the arrest set-up from the Heat tests), never touching the target.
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
      jobs: [{ ...SNATCH, marker: { x: -7.6, z: 2 }, target: { ...SNATCH.target, position: { x: KERB, z: 200 } } }],
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    pressInteract(sim);
    hold(sim, NEUTRAL_INPUT, 2);
    const targetId = sim.snapshot().job?.vehicleId;
    expect(targetId).toEqual(expect.any(Number));
    pressInteract(sim);
    goTo(sim, KERB - 2.2, 20, 0.8);
    pressInteract(sim);
    const after = waitForOutcome(sim, 60);
    expect(after.lastJobResult).toMatchObject({ outcome: 'failed', kind: 'snatch', reason: 'arrested' });
    expect(after.vehicles.some((v) => v.id === targetId)).toBe(false);
  });

  it('shows the reduced pay on the HUD after a witnessed take', () => {
    const sim = snatchStreet({ population: { pedestrians: [{ x: 7.6, z: SNATCH.target.position.z + 4 }] } });
    takeTarget(sim);
    expect(sim.snapshot().job?.payout).toBeLessThan(SNATCH.payout);
  });
});

describe('Snatch offers', () => {
  it('appear on Brine Key alongside Getaways, with a marked car at a kerb', () => {
    const offers = [1, 2, 3, 4, 5].flatMap((seed) => newSim({ seed, layout: undefined, save: FULL_ISLAND }).snapshot().jobOffers);
    const snatches = offers.filter((o) => o.kind === 'snatch');
    expect(snatches.length).toBeGreaterThan(0);
    expect(offers.some((o) => o.kind === 'getaway')).toBe(true);
    snatches.forEach((o) => {
      if (o.kind !== 'snatch') return;
      expect(o.target.colour).not.toBe('teal');
      expect(['muscle', 'hatchback', 'van']).toContain(o.target.type);
    });
  });
});
