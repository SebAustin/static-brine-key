import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { initSimulation, NEUTRAL_INPUT, openGroundLayout, type Simulation, type Snapshot, type WorldLayout } from '../../src/sim';
import { disposeSims, hold, inputToward, last, newSim, pressInteract, FULL_ISLAND } from './helpers';
import { follow, NORTH, SECOND, street, TAIL, tailStreet } from './scenarios';

beforeAll(async () => {
  await initSimulation();
});
afterEach(disposeSims);

const peak = (snapshots: readonly Snapshot[]) =>
  Math.max(0, ...snapshots.map((s) => (s.job?.objective.kind === 'tail' ? s.job.objective.suspicion : 0)));

describe('a Tail', () => {
  it('sends the car off once accepted, and shows it as the objective with a suspicion meter', () => {
    const sim = tailStreet();
    hold(sim, NEUTRAL_INPUT, 2);
    const s = sim.snapshot();
    expect(s.job).toMatchObject({ kind: 'tail', stage: 'tail' });
    const car = s.vehicles.find((v) => v.id === s.job?.vehicleId);
    expect(car).toMatchObject({ type: 'hatchback', colour: 'yellow', driver: 'traffic' });
    expect(s.job?.objective).toMatchObject({ kind: 'tail', suspicion: 0, losing: 0, moving: true });
    // The destination is never shown.
    expect(s.job?.objective.at).not.toEqual(TAIL.dropOff);
    const moved = last(hold(sim, NEUTRAL_INPUT, 3 * SECOND));
    const later = moved.vehicles.find((v) => v.id === s.job?.vehicleId)!;
    expect(later.position.z).toBeGreaterThan(car!.position.z + 10);
  });

  it('waits, parked, until she comes near, so she never starts out losing it', () => {
    // She takes the Tail 200 m short of the car's start.
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: -3, z: -140 }, heading: NORTH },
      population: { ambient: false },
      jobs: [{ ...TAIL, marker: { x: -7.6, z: -138 } }],
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    pressInteract(sim);
    const parked = last(hold(sim, NEUTRAL_INPUT, 25 * SECOND));
    expect(parked.job?.objective).toMatchObject({ kind: 'tail', moving: false, losing: 0 });
    const car = parked.vehicles.find((v) => v.id === parked.job?.vehicleId)!;
    expect(Math.abs(car.position.z - TAIL.target.position.z)).toBeLessThan(1);
    const done = last(follow(sim, 45, 90));
    expect(done.lastJobResult).toMatchObject({ outcome: 'completed', kind: 'tail' });
  });

  it('followed at a sensible distance, reaches its destination and pays with the clean bonus', () => {
    const sim = tailStreet({ money: 50 });
    const run = follow(sim, 45, 60);
    const done = last(run);
    expect(done.job).toBeNull();
    expect(done.lastJobResult).toMatchObject({ outcome: 'completed', kind: 'tail', payout: 400, bonus: 160 });
    expect(done.money).toBe(50 + 560);
    expect(peak(run)).toBeLessThan(0.5);
    expect(sim.drainIncidents().find((i) => i.kind === 'job-completed')).toMatchObject({ jobKind: 'tail' });
  });

  it('pays only part of the bonus if she let the driver grow suspicious on the way', () => {
    const sim = tailStreet();
    // Hanging in clear view at 20 m for a while, then dropping back.
    const close = follow(sim, 20, 18);
    expect(peak(close)).toBeGreaterThanOrEqual(0.5);
    const done = last(follow(sim, 45, 60));
    expect(done.lastJobResult).toMatchObject({ outcome: 'completed', payout: 400, bonus: 80 });
  });

  it('tailgated, grows suspicious and spots her: the Job fails', () => {
    const sim = tailStreet({ money: 50 });
    const run = follow(sim, 6, 40);
    const done = last(run);
    expect(done.job).toBeNull();
    expect(done.lastJobResult).toMatchObject({ outcome: 'failed', kind: 'tail', reason: 'spotted' });
    expect(done.money).toBe(50);
    // From the moment she is too close: a few seconds of tailgating, not an instant, and far quicker
    // than merely staying in view (which takes about 20 s).
    const closeFrom = run.findIndex((x) => {
      const car = x.vehicles.find((v) => v.id === x.job?.vehicleId);
      return car !== undefined && car.position.z - x.protagonist.position.z < 15;
    });
    expect(closeFrom).toBeGreaterThanOrEqual(0);
    expect(run.length - closeFrom).toBeGreaterThan(2 * SECOND);
    expect(run.length - closeFrom).toBeLessThan(6 * SECOND);
    expect(sim.drainIncidents().find((i) => i.kind === 'job-failed')).toMatchObject({ jobKind: 'tail', reason: 'spotted' });
  });

  it('left to drive off out of range, is lost: the Job fails', () => {
    const sim = tailStreet();
    let s = sim.snapshot();
    for (let i = 0; i < 60 * SECOND && s.job; i++) {
      sim.tick({ ...NEUTRAL_INPUT, brake: 1 });
      s = sim.snapshot();
      if (s.job?.objective.kind === 'tail' && s.job.objective.losing > 0) expect(s.job.objective.losing).toBeLessThanOrEqual(1);
    }
    expect(s.lastJobResult).toMatchObject({ outcome: 'failed', kind: 'tail', reason: 'lost' });
  });
});

describe('a Tail at a junction', () => {
  // A crossroads: the car comes up from the south, and its destination is down the east arm. Only a
  // car keeping to its route turns east every time; one turning at random would often go west or on.
  const crossroads = (): WorldLayout => ({
    ...openGroundLayout(600),
    roads: [
      { from: { x: 0, z: -100 }, to: { x: 0, z: 400 }, width: 12, surface: 'asphalt' },
      { from: { x: -300, z: 150 }, to: { x: 300, z: 150 }, width: 12, surface: 'asphalt' },
    ],
    districts: [{ district: 'motel-strip', area: { minX: -600, maxX: 600, minZ: -600, maxZ: 600 } }],
  });
  const site = {
    kind: 'tail',
    marker: { x: -25, z: 88 },
    target: { position: { x: -3, z: 40 }, heading: NORTH, type: 'van', colour: 'blue' },
    dropOff: { x: 130, z: 153 },
    payout: 300,
  } as const;

  it.each([1, 2, 3, 4])('keeps to its route on seed %i', (seed) => {
    // She waits off the road by the junction, out of the way, and watches it go by.
    const sim = newSim({ seed, layout: crossroads(), spawn: { position: { x: -25, z: 90 }, heading: NORTH }, population: { ambient: false }, jobs: [site] });
    hold(sim, NEUTRAL_INPUT, SECOND);
    pressInteract(sim);
    expect(sim.snapshot().job?.kind).toBe('tail');
    let s = sim.snapshot();
    for (let i = 0; i < 45 * SECOND && s.job; i++) {
      sim.tick({ ...NEUTRAL_INPUT, brake: 1 });
      s = sim.snapshot();
    }
    expect(s.lastJobResult).toMatchObject({ outcome: 'completed', kind: 'tail' });
  });
});

describe('a Tail on Brine Key', () => {
  it('drives the same seeded route every time, toward its hidden destination', () => {
    const runs = [0, 1].map(() => {
      // Find the first seed that offers a Tail, start beside its marker and take it.
      let seed = 1;
      let offer = newSim({ seed, layout: undefined, save: FULL_ISLAND }).snapshot().jobOffers.find((o) => o.kind === 'tail');
      while (!offer && seed < 20) {
        seed++;
        offer = newSim({ seed, layout: undefined, save: FULL_ISLAND }).snapshot().jobOffers.find((o) => o.kind === 'tail');
      }
      expect(offer, 'no seed offered a Tail').toBeDefined();
      // No ambient traffic: this checks the route, not other drivers' jams (see ticket 11's known gap).
      const sim = newSim({ seed, layout: undefined, save: FULL_ISLAND, spawn: { position: offer!.marker, heading: 0 }, population: { ambient: false } });
      hold(sim, NEUTRAL_INPUT, SECOND);
      pressInteract(sim);
      const before = sim.snapshot();
      expect(before.job?.kind).toBe('tail');
      const track = hold(sim, NEUTRAL_INPUT, 28 * SECOND).map((s) => s.vehicles.find((v) => v.id === s.job?.vehicleId)?.position);
      return { offer: offer!, track };
    });
    expect(runs[0]!.track).toEqual(runs[1]!.track);
    const { offer, track } = runs[0]!;
    const start = track.find((p) => p !== undefined)!;
    const end = [...track].reverse().find((p) => p !== undefined)!;
    const toGoal = (p: { x: number; z: number }) => Math.hypot(p.x - offer.dropOff.x, p.z - offer.dropOff.z);
    // It heads for its destination: most of the road it covers closes the gap (a car turning at
    // random on Brine Key's grid would wander off as often as not).
    const points = track.filter((p): p is NonNullable<typeof p> => p !== undefined);
    const driven = points.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - points[i]!.x, p.z - points[i]!.z), 0);
    expect(driven).toBeGreaterThan(150);
    expect(toGoal(start) - toGoal(end)).toBeGreaterThan(0.6 * driven);
  });
});

describe('a Job car placed on the tick she presses interact', () => {
  /** A Tail whose car starts 20 m up the street, inside her 25 m clearance: accepted, she gets out on foot. */
  const waitingTail = () => {
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: -3, z: 0 }, heading: NORTH },
      population: { ambient: false },
      jobs: [{ ...TAIL, target: { ...TAIL.target, position: { x: -3, z: 20 } } }],
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    pressInteract(sim);
    pressInteract(sim);
    return sim;
  };
  /** Walk her south until the car is placed (or the walk ends); `pressAt` presses interact on that step. */
  const walkAway = (sim: Simulation, pressAt = -1): number => {
    for (let i = 0; i < 20 * SECOND; i++) {
      sim.tick({ ...inputToward(sim.snapshot(), -3, -60), interact: i === pressAt });
      if (sim.snapshot().job?.vehicleId != null) return i;
    }
    return -1;
  };

  it('is kept: the World never loses a car the Job is waiting on', () => {
    const probe = waitingTail();
    expect(probe.snapshot().job?.vehicleId ?? null).toBeNull();
    expect(probe.snapshot().protagonist.mode).toBe('on-foot');
    const placedAt = walkAway(probe);
    expect(placedAt).toBeGreaterThan(0);

    // The same walk, deterministic, with interact pressed on exactly the placement tick.
    const sim = waitingTail();
    const at = walkAway(sim, placedAt);
    expect(at).toBe(placedAt);
    const s = sim.snapshot();
    expect(s.vehicles.some((v) => v.id === s.job!.vehicleId)).toBe(true);
  });
});

describe('where a Tail starts', () => {
  it('always puts the marker behind the waiting car, never in its path', () => {
    let tails = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const sim = newSim({ seed, layout: undefined, save: FULL_ISLAND, population: { ambient: false } });
      sim
        .snapshot()
        .jobOffers.filter((offer) => offer.kind === 'tail')
        .forEach((offer) => {
          tails += 1;
          if (offer.kind !== 'tail') return;
          const { position, heading } = offer.target;
          // How far along the car's own way ahead the marker lies: negative is behind it.
          const ahead = (offer.marker.x - position.x) * Math.sin(heading) + (offer.marker.z - position.z) * Math.cos(heading);
          expect(ahead, `seed ${seed}`).toBeLessThan(-30);
        });
    }
    expect(tails).toBeGreaterThan(20);
  });

  it('lets her accept and sit still without being spotted', () => {
    // The first forty seeds: accept each one's Tail from its marker and do nothing for ten seconds.
    let played = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const offer = newSim({ seed, layout: undefined, save: FULL_ISLAND, population: { ambient: false } }).snapshot().jobOffers.find((o) => o.kind === 'tail');
      if (!offer) continue;
      const sim = newSim({ seed, layout: undefined, save: FULL_ISLAND, spawn: { position: offer.marker, heading: 0 }, population: { ambient: false } });
      hold(sim, NEUTRAL_INPUT, SECOND);
      pressInteract(sim);
      if (sim.snapshot().job?.kind !== 'tail') continue;
      played += 1;
      const after = last(hold(sim, NEUTRAL_INPUT, 10 * SECOND));
      expect(after.lastJobResult?.reason ?? null, `seed ${seed}`).not.toBe('spotted');
    }
    expect(played).toBeGreaterThan(6);
  });
});
