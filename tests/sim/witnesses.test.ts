import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  initSimulation,
  NEUTRAL_INPUT,
  openGroundLayout,
  TICK_RATE,
  VEHICLE_COLOURS,
  type Obstacle,
  type Simulation,
  type Vec2,
  type WorldLayout,
} from '../../src/sim';
import { disposeSims, driven, goTo, hold, newSim, pressInteract, THROTTLE } from './helpers';

const SECOND = TICK_RATE;
const NORTH = 0;
/** Parked cars sit half on the kerb: 6.35 m from the centre of a 12 m road. */
const KERB = 6.35;

/** A north–south street through the Motel Strip with a white van parked at the east kerb. */
function street(obstacles: Obstacle[] = []): WorldLayout {
  return {
    ...openGroundLayout(400),
    roads: [{ from: { x: 0, z: -300 }, to: { x: 0, z: 300 }, width: 12, surface: 'asphalt' }],
    districts: [{ district: 'motel-strip', area: { minX: -400, maxX: 400, minZ: -400, maxZ: 400 } }],
    parkingSpots: [{ spawn: { position: { x: KERB, z: 20 }, heading: NORTH }, type: 'van', colour: 'white' }],
    obstacles,
  };
}

beforeAll(async () => {
  await initSimulation();
});
afterEach(disposeSims);

/** Rosa gets out of her car and steals the parked van. Returns the sim after the theft. */
function stealVan(people: Vec2[], options: { seed?: number; obstacles?: Obstacle[] } = {}): Simulation {
  const sim = newSim({
    seed: options.seed ?? 1,
    layout: street(options.obstacles),
    spawn: { position: { x: -3, z: 0 }, heading: NORTH },
    population: { ambient: false, pedestrians: people },
  });
  hold(sim, NEUTRAL_INPUT, SECOND);
  pressInteract(sim);
  goTo(sim, KERB - 2.2, 20, 0.8);
  const taken = pressInteract(sim);
  expect(driven(taken).type).toBe('van');
  return sim;
}

describe('Witnesses and Reports', () => {
  it('turns a nearby pedestrian with a clear view into a Witness who reports what they saw', () => {
    const sim = stealVan([{ x: 7.6, z: 24 }]);
    const [incident] = sim.drainIncidents();
    expect(incident).toMatchObject({ kind: 'vehicle-taken', witnessCount: 1, district: 'motel-strip', outfit: 'pink-jacket' });
    const [report] = sim.snapshot().reports;
    expect(report).toMatchObject({
      incidentKind: 'vehicle-taken',
      district: 'motel-strip',
      vehicleType: { value: 'van', confidence: 1 },
      colour: { value: 'white', confidence: 1 },
      outfit: { value: 'pink-jacket' },
    });
  });

  it('makes the Witness run', () => {
    const sim = stealVan([{ x: 7.6, z: 24 }]);
    expect(sim.snapshot().pedestrians[0]?.fleeing).toBe(true);
  });

  it('records no Witnesses when nobody is around', () => {
    const sim = stealVan([]);
    expect(sim.drainIncidents()).toMatchObject([{ kind: 'vehicle-taken', witnessCount: 0 }]);
    expect(sim.snapshot().reports).toEqual([]);
  });

  it('ignores people out of range', () => {
    const sim = stealVan([{ x: -7.6, z: 75 }]);
    expect(sim.snapshot().reports).toEqual([]);
  });

  it('ignores people whose view is blocked by a building', () => {
    const wall: Obstacle = { kind: 'building', centre: { x: 0, y: 5, z: 32 }, halfExtents: { x: 14, y: 5, z: 1 }, yaw: 0 };
    const seen = stealVan([{ x: -7.6, z: 40 }]);
    expect(seen.snapshot().reports).toHaveLength(1);
    const hidden = stealVan([{ x: -7.6, z: 40 }], { obstacles: [wall] });
    expect(hidden.snapshot().reports).toEqual([]);
  });

  it('gives distant Witnesses low confidence, and sometimes they get the colour wrong', () => {
    const reports = Array.from({ length: 24 }, (_, i) => stealVan([{ x: -7.6, z: 48 }], { seed: i + 1 }).snapshot().reports[0]!);
    reports.forEach((r) => {
      expect(r.colour!.confidence).toBeLessThan(0.75);
      expect(VEHICLE_COLOURS).toContain(r.colour!.value);
    });
    // At this range confidence is about 0.4, which by design gets a detail wrong ~40% of the time.
    const wrong = reports.filter((r) => r.colour!.value !== 'white');
    expect(wrong.length).toBeGreaterThan(reports.length * 0.15);
    expect(wrong.length).toBeLessThan(reports.length * 0.7);
  });

  it('flags on screen that she has been seen, for a few seconds', () => {
    const sim = stealVan([{ x: 7.6, z: 24 }]);
    expect(sim.snapshot().witnessed).toBe(true);
    hold(sim, NEUTRAL_INPUT, 4 * SECOND);
    expect(sim.snapshot().witnessed).toBe(false);
  });
});

describe('ramming', () => {
  /** Rosa drives flat out along the kerb into the parked van. */
  function ram(people: Vec2[]): Simulation {
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: KERB, z: -60 }, heading: NORTH },
      population: { ambient: false, pedestrians: people },
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    hold(sim, THROTTLE, 6 * SECOND);
    return sim;
  }

  it('counts as a crime against the vehicle she hits', () => {
    const sim = ram([]);
    const van = sim.snapshot().vehicles.find((v) => v.type === 'van')!;
    const rams = sim.drainIncidents().filter((i) => i.kind === 'ram');
    expect(rams).toHaveLength(1);
    expect(rams[0]).toMatchObject({ vehicleType: 'hatchback', colour: 'teal', witnessCount: 0, victimVehicleId: van.id });
  });

  it('is reported by a Witness, who cannot make out her clothes from the pavement while she drives', () => {
    // About 20 m away: well past the 12 m at which clothes show through a windscreen.
    const sim = ram([{ x: -7.6, z: 36 }]);
    const report = sim.snapshot().reports.find((r) => r.incidentKind === 'ram');
    expect(report).toBeDefined();
    expect(report!.outfit).toBeNull();
    expect(report!.vehicleType).not.toBeNull();
  });

  it('counts a scrape against the same car only once', () => {
    const sim = ram([]);
    // Keep pushing against the van for several seconds.
    hold(sim, THROTTLE, 5 * SECOND);
    expect(sim.drainIncidents().filter((i) => i.kind === 'ram')).toHaveLength(1);
  });
});
