import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  brineKey,
  initSimulation,
  NEUTRAL_INPUT,
  openGroundLayout,
  TICK_RATE,
  type Snapshot,
  type VehicleState,
  type WorldLayout,
} from '../../src/sim';
import { disposeSims, driven, goTo, hold, last, newSim, pressInteract, THROTTLE, FULL_ISLAND } from './helpers';

const SECOND = TICK_RATE;
const NORTH = 0;

/** A straight north–south road, 12 m wide, through the Motel Strip. Northbound lane: x = -3. */
function street(extra: Partial<WorldLayout> = {}): WorldLayout {
  return {
    ...openGroundLayout(500),
    roads: [{ from: { x: 0, z: -400 }, to: { x: 0, z: 400 }, width: 12, surface: 'asphalt' }],
    districts: [{ district: 'motel-strip', area: { minX: -500, maxX: 500, minZ: -500, maxZ: 500 } }],
    ...extra,
  };
}

/** The street plus an east–west road crossing it at z = 100. */
const crossroads = street({
  roads: [
    { from: { x: 0, z: -400 }, to: { x: 0, z: 400 }, width: 12, surface: 'asphalt' },
    { from: { x: -300, z: 100 }, to: { x: 300, z: 100 }, width: 12, surface: 'asphalt' },
  ],
});

const traffic = (s: Snapshot): VehicleState[] => s.vehicles.filter((v) => v.driver === 'traffic');
const only = <T>(items: readonly T[]): T => {
  expect(items).toHaveLength(1);
  return items[0]!;
};

beforeAll(async () => {
  await initSimulation();
});
afterEach(disposeSims);

describe('traffic', () => {
  it('drives up its own lane at the District speed limit', () => {
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: 200, z: 0 }, heading: NORTH },
      population: { ambient: false, traffic: [{ position: { x: -3, z: 0 }, heading: NORTH }] },
    });
    const run = hold(sim, NEUTRAL_INPUT, 12 * SECOND).map((s) => only(traffic(s)));
    const cruising = run.slice(4 * SECOND);
    cruising.forEach((car) => {
      expect(car.position.x).toBeGreaterThan(-4.6);
      expect(car.position.x).toBeLessThan(-1.4);
    });
    expect(last(run).position.z).toBeGreaterThan(60);
    const top = Math.max(...run.map((c) => c.speed));
    expect(top).toBeGreaterThan(9);
    expect(top).toBeLessThan(15);
  });

  it('stops at a junction before driving on through it', () => {
    const sim = newSim({
      layout: crossroads,
      spawn: { position: { x: 250, z: -300 }, heading: NORTH },
      population: { ambient: false, traffic: [{ position: { x: -3, z: 20 }, heading: NORTH }] },
    });
    const run = hold(sim, NEUTRAL_INPUT, 40 * SECOND).map((s) => only(traffic(s)));
    const approaching = run.filter((c) => c.position.z > 75 && c.position.z < 100 && Math.abs(c.position.x) < 8);
    expect(Math.min(...approaching.map((c) => Math.abs(c.speed)))).toBeLessThan(1);
    const end = last(run).position;
    expect(Math.hypot(end.x, end.z - 100)).toBeGreaterThan(25);
  });

  it('stops behind a stopped car instead of hitting it', () => {
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: -3, z: 70 }, heading: NORTH },
      population: { ambient: false, traffic: [{ position: { x: -3, z: 0 }, heading: NORTH }] },
    });
    const end = last(hold(sim, NEUTRAL_INPUT, 20 * SECOND));
    const car = only(traffic(end));
    expect(Math.abs(car.speed)).toBeLessThan(0.5);
    expect(car.position.z).toBeLessThan(70 - 4);
    expect(car.position.z).toBeGreaterThan(70 - 20);
    expect(car.damage).toBe(0);
    expect(driven(end).damage).toBe(0);
  });

  it('completes turns between roads of different widths instead of circling the junction', () => {
    // The 18 m Strip meets a 12 m avenue: lanes sit at different offsets.
    const layout = street({
      roads: [
        { from: { x: -300, z: 0 }, to: { x: 300, z: 0 }, width: 18, surface: 'asphalt' },
        { from: { x: 0, z: -300 }, to: { x: 0, z: 300 }, width: 12, surface: 'asphalt' },
      ],
    });
    // Several seeds so the random turn choice covers left, right and straight on.
    [1, 2, 3, 4, 5, 6].forEach((seed) => {
      const sim = newSim({
        seed,
        layout,
        spawn: { position: { x: 250, z: 250 }, heading: NORTH },
        population: { ambient: false, traffic: [{ position: { x: -80, z: 4.5 }, heading: Math.PI / 2 }] },
      });
      const end = only(traffic(last(hold(sim, NEUTRAL_INPUT, 40 * SECOND))));
      expect(Math.hypot(end.position.x, end.position.z), `seed ${seed}`).toBeGreaterThan(40);
    });
  });

  it('can be carjacked once stopped: the driver bolts and it counts as taking a vehicle', () => {
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: -3, z: 70 }, heading: NORTH },
      population: { ambient: false, traffic: [{ position: { x: -3, z: 0 }, heading: NORTH }] },
    });
    hold(sim, NEUTRAL_INPUT, 20 * SECOND);
    const stopped = only(traffic(sim.snapshot()));
    pressInteract(sim);
    sim.drainIncidents();
    goTo(sim, stopped.position.x + 2.2, stopped.position.z, 0.8);
    const after = pressInteract(sim);
    expect(driven(after).id).toBe(stopped.id);
    expect(driven(after).driver).toBe('protagonist');
    expect(sim.drainIncidents()).toMatchObject([{ kind: 'vehicle-taken', vehicleId: stopped.id }]);
    expect(after.pedestrians.some((p) => p.fleeing)).toBe(true);
  });
});

describe('pedestrians', () => {
  it('walk along the pavement, off the road', () => {
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: 200, z: 0 }, heading: NORTH },
      population: { ambient: false, pedestrians: [{ x: 7.2, z: 0 }] },
    });
    const run = hold(sim, NEUTRAL_INPUT, 20 * SECOND).map((s) => only(s.pedestrians));
    expect(Math.abs(last(run).position.z)).toBeGreaterThan(10);
    run.forEach((p) => {
      expect(Math.abs(p.position.x)).toBeGreaterThan(6.2);
      expect(Math.abs(p.position.x)).toBeLessThan(9);
    });
  });

  it('get out of the way of a speeding vehicle', () => {
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: 4.5, z: 0 }, heading: NORTH },
      population: { ambient: false, pedestrians: [{ x: 7.2, z: 90 }] },
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    const run = hold(sim, THROTTLE, 6 * SECOND);
    const closest = Math.min(
      ...run.map((s) => {
        const p = only(s.pedestrians).position;
        const c = driven(s).position;
        return Math.hypot(p.x - c.x, p.z - c.z);
      }),
    );
    expect(run.some((s) => only(s.pedestrians).fleeing)).toBe(true);
    expect(closest).toBeGreaterThan(2.5);
    // They back off to the building line (road half-width 6 m + 2.4 m), never into the road.
    expect(Math.max(...run.map((s) => only(s.pedestrians).position.x))).toBeGreaterThan(8.2);
  });
});

describe('living streets on Brine Key', () => {
  const motelStrip = { position: { x: -200, z: 0 }, heading: Math.PI / 2 };
  const backroads = { position: { x: 420, z: 100 }, heading: NORTH };

  it('fills the streets around her with traffic and pedestrians, and only around her', () => {
    const sim = newSim({ layout: undefined, spawn: motelStrip, save: FULL_ISLAND });
    const run = hold(sim, NEUTRAL_INPUT, 15 * SECOND);
    const end = last(run);
    expect(traffic(end).length).toBeGreaterThan(0);
    expect(end.pedestrians.length).toBeGreaterThan(0);
    run.forEach((s) => {
      traffic(s).forEach((v) => expect(Math.hypot(v.position.x + 200, v.position.z)).toBeLessThan(300));
      s.pedestrians.forEach((p) => expect(Math.hypot(p.position.x + 200, p.position.z)).toBeLessThan(300));
    });
  });

  it('is busier on the Motel Strip than in the Backroads', () => {
    const crowd = (spawn: typeof motelStrip) => {
      const sim = newSim({ layout: undefined, spawn, save: FULL_ISLAND });
      const end = last(hold(sim, NEUTRAL_INPUT, 15 * SECOND));
      return end.pedestrians.length + traffic(end).length;
    };
    expect(crowd(motelStrip)).toBeGreaterThan(crowd(backroads) * 2);
  });

  it('keeps its traffic from crashing into anything while she waits', () => {
    const sim = newSim({ layout: undefined, spawn: motelStrip, save: FULL_ISLAND });
    const end = last(hold(sim, NEUTRAL_INPUT, 60 * SECOND));
    const wrecks = traffic(end).filter((v) => v.damage > 0).map((v) => `${v.id}:${v.damage.toFixed(2)}`);
    expect(wrecks).toEqual([]);
    expect(driven(end).damage).toBe(0);
  });

  it(
    'keeps traffic flowing for minutes without gridlock, and never drives through anyone',
    () => {
      // Soak test (review finding): problems such as cars circling a junction appear only over minutes.
      const sim = newSim({ layout: undefined, spawn: motelStrip, seed: 11, save: FULL_ISLAND });
      const island = brineKey();
      const onRoad = (x: number, z: number) =>
        island.roads.some((r) => {
          const dx = r.to.x - r.from.x;
          const dz = r.to.z - r.from.z;
          const t = Math.max(0, Math.min(1, ((x - r.from.x) * dx + (z - r.from.z) * dz) / (dx * dx + dz * dz)));
          return Math.hypot(x - (r.from.x + t * dx), z - (r.from.z + t * dz)) < r.width / 2;
        });
      const history = new Map<number, { tick: number; x: number; z: number }[]>();
      const seenPeople = new Set<number>();
      const faults: string[] = [];
      for (let t = 0; t < 180 * SECOND; t++) {
        sim.tick(NEUTRAL_INPUT);
        if (t % 10 !== 0) continue;
        const s = sim.snapshot();
        s.pedestrians.forEach((p) => {
          if (!seenPeople.has(p.id) && onRoad(p.position.x, p.position.z)) faults.push(`person ${p.id} appeared in a road`);
          seenPeople.add(p.id);
          traffic(s).forEach((v) => {
            if (Math.hypot(v.position.x - p.position.x, v.position.z - p.position.z) < 1) {
              faults.push(`car ${v.id} drove through person ${p.id} at tick ${s.tick}`);
            }
          });
        });
        traffic(s).forEach((v) => {
          const track = [...(history.get(v.id) ?? []), { tick: s.tick, x: v.position.x, z: v.position.z }];
          history.set(v.id, track);
          const nearRosa = Math.hypot(v.position.x - motelStrip.position.x, v.position.z - motelStrip.position.z) < 45;
          const then = track.find((p) => p.tick >= s.tick - 40 * SECOND);
          if (!nearRosa && then && s.tick - then.tick >= 40 * SECOND - 10 && Math.hypot(v.position.x - then.x, v.position.z - then.z) < 15) {
            faults.push(`car ${v.id} made no progress for 40 s near ${v.position.x.toFixed(0)},${v.position.z.toFixed(0)}`);
          }
        });
      }
      expect([...new Set(faults)].slice(0, 10)).toEqual([]);
    },
    180_000,
  );

  it('is reproducible: the same seed brings the same traffic and pedestrians', () => {
    const play = () => {
      const sim = newSim({ layout: undefined, spawn: motelStrip, seed: 5, save: FULL_ISLAND });
      const end = last(hold(sim, NEUTRAL_INPUT, 15 * SECOND));
      return { vehicles: end.vehicles, pedestrians: end.pedestrians };
    };
    expect(play()).toEqual(play());
  });
});
