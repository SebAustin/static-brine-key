import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { initSimulation, NEUTRAL_INPUT, openGroundLayout, TICK_RATE, type PlayerInput, type WorldLayout } from '../../src/sim';
import { disposeSims, driven, FULL_ISLAND, goTo, hold, INTERACT, last, newSim, pressInteract, THROTTLE } from './helpers';

const SECOND = TICK_RATE;

/** Open ground with a parked civilian car to the Protagonist's left (+x) and a wall far ahead. */
const yard: WorldLayout = {
  ...openGroundLayout(300),
  obstacles: [
    { kind: 'wall', centre: { x: 0, y: 1.5, z: 60 }, halfExtents: { x: 40, y: 1.5, z: 0.5 }, yaw: 0 },
  ],
  parkingSpots: [{ spawn: { position: { x: 10, z: 0 }, heading: 0 }, type: 'van', colour: 'white' }],
};

beforeAll(async () => {
  await initSimulation();
});
afterEach(disposeSims);

function settled() {
  const sim = newSim({ layout: yard });
  hold(sim, NEUTRAL_INPUT, SECOND);
  return sim;
}

describe('on foot and taking vehicles', () => {
  it('starts each Night behind the wheel of her own teal hatchback', () => {
    const snap = settled().snapshot();
    expect(snap.protagonist.mode).toBe('driving');
    expect(driven(snap)).toMatchObject({ type: 'hatchback', colour: 'teal', owner: 'protagonist' });
  });

  it('gets out beside the car with one press of interact', () => {
    const sim = settled();
    const car = driven(sim.snapshot());
    const out = pressInteract(sim);
    expect(out.protagonist.mode).toBe('on-foot');
    expect(out.vehicle).toBeNull();
    expect(Math.hypot(out.protagonist.position.x - car.position.x, out.protagonist.position.z - car.position.z)).toBeLessThan(3.5);
  });

  it('treats a held interact as a single press', () => {
    const sim = settled();
    hold(sim, INTERACT, SECOND);
    expect(sim.snapshot().protagonist.mode).toBe('on-foot');
  });

  it('will not bail out of a moving car', () => {
    const sim = settled();
    hold(sim, THROTTLE, 2 * SECOND);
    sim.tick({ ...THROTTLE, interact: true });
    expect(sim.snapshot().protagonist.mode).toBe('driving');
  });

  it('walks forward, turns, and is stopped by walls', () => {
    const sim = settled();
    const start = pressInteract(sim).protagonist.position;
    const walked = last(hold(sim, THROTTLE, 2 * SECOND)).protagonist.position;
    const distance = Math.hypot(walked.x - start.x, walked.z - start.z);
    expect(distance).toBeGreaterThan(5);
    expect(distance).toBeLessThan(16);
    // Keep walking at the wall ahead: she must stop in front of it.
    const atWall = last(hold(sim, THROTTLE, 20 * SECOND)).protagonist.position;
    expect(atWall.z).toBeLessThan(59.5);
  });

  it('takes a parked civilian vehicle and records it as an Incident', () => {
    const sim = settled();
    pressInteract(sim);
    sim.drainIncidents();
    goTo(sim, 8, 0, 1);
    const inVan = pressInteract(sim);
    expect(inVan.protagonist.mode).toBe('driving');
    expect(driven(inVan)).toMatchObject({ type: 'van', colour: 'white', owner: 'civilian' });
    const incidents = sim.drainIncidents();
    expect(incidents).toHaveLength(1);
    expect(incidents[0]).toMatchObject({ kind: 'vehicle-taken', vehicleType: 'van', colour: 'white' });
  });

  it('records nothing when she gets back into her own car', () => {
    const sim = settled();
    const own = driven(sim.snapshot()).id;
    pressInteract(sim);
    const back = pressInteract(sim);
    expect(driven(back).id).toBe(own);
    expect(sim.drainIncidents()).toEqual([]);
  });

  it('switches the current vehicle when she exits one and enters another', () => {
    const sim = settled();
    const own = driven(sim.snapshot()).id;
    pressInteract(sim);
    goTo(sim, 8, 0, 1);
    const swapped = pressInteract(sim);
    expect(driven(swapped).id).not.toBe(own);
  });

  it('offers to get in or take a vehicle only when one is close enough', () => {
    const sim = settled();
    const out = pressInteract(sim);
    expect(out.interaction).toMatchObject({ kind: 'enter' });
    goTo(sim, 8, 0, 1);
    expect(sim.snapshot().interaction).toMatchObject({ kind: 'take' });
    // Walk away along the van's side, not back through her own car.
    goTo(sim, 8, -30, 2);
    expect(sim.snapshot().interaction).toBeNull();
  });

  it('drives the vehicle she took', () => {
    const sim = settled();
    pressInteract(sim);
    goTo(sim, 8, 0, 1);
    const inVan = pressInteract(sim);
    const after = last(hold(sim, THROTTLE, 3 * SECOND));
    expect(driven(after).id).toBe(driven(inVan).id);
    expect(driven(after).speed).toBeGreaterThan(8);
  });

  it('never offers a wrecked vehicle', () => {
    const sim = newSim({
      layout: {
        ...yard,
        obstacles: [{ kind: 'wall', centre: { x: 0, y: 2, z: 22 }, halfExtents: { x: 30, y: 2, z: 1 }, yaw: 0 }],
      },
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    for (let i = 0; i < 20 && !driven(sim.snapshot()).stalled; i++) {
      hold(sim, { ...NEUTRAL_INPUT, brake: 1 }, 3 * SECOND);
      hold(sim, THROTTLE, 3 * SECOND);
    }
    hold(sim, NEUTRAL_INPUT, SECOND);
    const out = pressInteract(sim);
    expect(out.protagonist.mode).toBe('on-foot');
    expect(out.interaction).toBeNull();
  });

  it('stays in the car when there is no room to get out', () => {
    const boxed: WorldLayout = {
      ...openGroundLayout(100),
      obstacles: [
        { kind: 'wall', centre: { x: 1.4, y: 1, z: 0 }, halfExtents: { x: 0.3, y: 1, z: 4 }, yaw: 0 },
        { kind: 'wall', centre: { x: -1.4, y: 1, z: 0 }, halfExtents: { x: 0.3, y: 1, z: 4 }, yaw: 0 },
        { kind: 'wall', centre: { x: 0, y: 1, z: -2.6 }, halfExtents: { x: 2, y: 1, z: 0.3 }, yaw: 0 },
      ],
    };
    const sim = newSim({ layout: boxed });
    hold(sim, NEUTRAL_INPUT, SECOND);
    expect(pressInteract(sim).protagonist.mode).toBe('driving');
  });

  it('cannot bail out of a car sliding sideways', () => {
    // The muscle car spins out on a handbrake turn: sideways at speed with almost no forward speed.
    const sim = newSim({ layout: openGroundLayout(3000), startingVehicle: { type: 'muscle', colour: 'red' } });
    hold(sim, NEUTRAL_INPUT, SECOND);
    hold(sim, THROTTLE, 4 * SECOND);
    let slid = false;
    for (let i = 0; i < 4 * SECOND && !slid; i++) {
      const v = driven(sim.snapshot());
      if (Math.abs(v.speed) < 3 && Math.hypot(v.velocity.x, v.velocity.z) > 5) {
        slid = true;
        sim.tick({ ...NEUTRAL_INPUT, interact: true });
        expect(sim.snapshot().protagonist.mode).toBe('driving');
      } else {
        sim.tick({ ...NEUTRAL_INPUT, steer: 1, handbrake: true, throttle: i < 30 ? 1 : 0 });
      }
    }
    expect(slid, 'the scenario never produced a sideways slide').toBe(true);
  });

  it('replays an on-foot Night identically from the same seed and inputs', () => {
    const play = () => {
      const sim = settled();
      pressInteract(sim);
      goTo(sim, 8, 0, 1);
      pressInteract(sim);
      hold(sim, { ...THROTTLE, steer: 0.5 }, 2 * SECOND);
      return sim.snapshot();
    };
    expect(play()).toEqual(play());
  });

  it('can be disposed while she is on foot', () => {
    const sim = settled();
    pressInteract(sim);
    expect(() => sim.dispose()).not.toThrow();
  });

  it('leaves parked vehicles where they are', () => {
    const sim = settled();
    const before = sim.snapshot().vehicles.find((v) => v.owner === 'civilian')!.position;
    hold(sim, NEUTRAL_INPUT, 5 * SECOND);
    const after = sim.snapshot().vehicles.find((v) => v.owner === 'civilian')!.position;
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.05);
  });
});

describe('interact as the Night opens', () => {
  /** Ticks until she is on foot after `inputs`, then neutral input; null if she never gets out. */
  const getsOutAt = (inputs: readonly PlayerInput[]): number | null => {
    const sim = newSim();
    for (let tick = 0; tick < 120; tick++) {
      sim.tick(inputs[tick] ?? NEUTRAL_INPUT);
      if (sim.snapshot().protagonist.mode === 'on-foot') return sim.snapshot().tick;
    }
    return null;
  };
  it('keeps a tap made while the car is still settling, and acts on it as soon as it has', () => {
    // One tick of the key, five ticks into the Night: long before anything can be left.
    const tapped = getsOutAt([...Array.from({ length: 5 }, () => NEUTRAL_INPUT), INTERACT]);
    // The first moment anyone can get out: a press made exactly as settling ends.
    const earliest = Math.min(...[40, 44, 45, 46, 50].map((wait) => getsOutAt([...Array.from({ length: wait }, () => NEUTRAL_INPUT), INTERACT]) ?? Infinity));
    expect(tapped).not.toBeNull();
    expect(tapped).toBe(earliest);
  });

  it('acts once on a key held from the first tick, not again when it is still down', () => {
    const sim = newSim();
    for (let tick = 0; tick < 200; tick++) sim.tick(INTERACT);
    // Out of the car, and not straight back in.
    expect(sim.snapshot().protagonist.mode).toBe('on-foot');
  });
});

describe('walking on Brine Key itself', () => {
  // The island's ground is far larger than any test ground. As one box it jammed her after a step
  // or two; this walks the real island, in every District and across the joins in its ground.
  const PLACES: readonly { name: string; x: number; z: number; heading: number }[] = [
    { name: 'the Motel Strip, main road', x: -200, z: 4.5, heading: Math.PI / 2 },
    { name: 'the Motel Strip, the other lane', x: -200, z: -4.5, heading: Math.PI / 2 },
    { name: 'the Motel Strip, an avenue', x: -100, z: 60, heading: 0 },
    { name: 'the Marina', x: -471.75, z: -50, heading: 0 },
    { name: 'the Causeway', x: 400, z: -92, heading: Math.PI / 2 },
    { name: 'the Backroads', x: 418, z: 100, heading: 0 },
    { name: 'the far east shore', x: 745, z: -300, heading: 0 },
    { name: 'across a join in the ground, east to west', x: -122, z: 4.5, heading: Math.PI / 2 },
    { name: 'across a join in the ground, north to south', x: -100, z: -4, heading: 0 },
  ];

  it.each(PLACES)('she walks at walking pace in $name', ({ x, z, heading }) => {
    const sim = newSim({ layout: undefined, save: FULL_ISLAND, seed: 7, spawn: { position: { x, z }, heading }, population: { ambient: false } });
    for (let tick = 0; tick < SECOND; tick++) sim.tick(NEUTRAL_INPUT);
    sim.tick(INTERACT);
    for (let tick = 0; tick < SECOND / 2; tick++) sim.tick(NEUTRAL_INPUT);
    const from = sim.snapshot().protagonist;
    expect(from.mode).toBe('on-foot');
    for (let tick = 0; tick < 2 * SECOND; tick++) sim.tick({ ...NEUTRAL_INPUT, throttle: 1 });
    const to = sim.snapshot().protagonist;
    const walked = Math.hypot(to.position.x - from.position.x, to.position.z - from.position.z);
    // Two seconds at 4.5 m/s is 9 m; anything much less means something stopped her.
    expect(walked).toBeGreaterThan(7);
    // And she stands on the ground, not in it.
    expect(Math.abs(to.position.y - from.position.y)).toBeLessThan(0.02);
  });
});
