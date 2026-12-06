import { expect } from 'vitest';
import {
  NEUTRAL_INPUT,
  newSave,
  openGroundLayout,
  TICK_RATE,
  type Obstacle,
  type PopulationOptions,
  type Simulation,
  type Snapshot,
  type WorldLayout,
} from '../../src/sim';
import { driven, driveTo, goTo, hold, inputToward, newSim, pressInteract } from './helpers';

export const SECOND = TICK_RATE;
export const NORTH = 0;
export const SOUTH = Math.PI;
/** Parked cars sit half on the kerb: 6.35 m from the centre of a 12 m road. */
export const KERB = 6.35;

/** Where the test street's respray bay (west kerb) and wardrobe stash (east pavement) are. */
export const RESPRAY = { x: -KERB, z: 90 } as const;
export const WARDROBE = { x: 7.6, z: 32 } as const;

/**
 * A north–south street through the Motel Strip with a white van parked at the east kerb at z = 20,
 * a respray bay up the street and a wardrobe stash on the pavement.
 */
export function street(obstacles: Obstacle[] = []): WorldLayout {
  return {
    ...openGroundLayout(600),
    roads: [{ from: { x: 0, z: -500 }, to: { x: 0, z: 500 }, width: 12, surface: 'asphalt' }],
    districts: [{ district: 'motel-strip', area: { minX: -600, maxX: 600, minZ: -600, maxZ: 600 } }],
    parkingSpots: [{ spawn: { position: { x: KERB, z: 20 }, heading: NORTH }, type: 'van', colour: 'white' }],
    services: [
      { kind: 'respray', position: RESPRAY, heading: NORTH },
      { kind: 'wardrobe', position: WARDROBE, heading: NORTH },
    ],
    obstacles,
  };
}

export interface StealOptions {
  readonly seed?: number;
  readonly obstacles?: Obstacle[];
  readonly population?: PopulationOptions;
  readonly money?: number;
}

/** Rosa gets out of her teal hatchback at (-3, 0) and steals the white van. Returns the sim after the theft. */
export function stealVan(options: StealOptions = {}): Simulation {
  const sim = newSim({
    seed: options.seed ?? 1,
    save: { ...newSave(), money: options.money ?? 0 },
    layout: street(options.obstacles),
    spawn: { position: { x: -3, z: 0 }, heading: NORTH },
    population: { ambient: false, ...options.population },
  });
  hold(sim, NEUTRAL_INPUT, SECOND);
  pressInteract(sim);
  goTo(sim, KERB - 2.2, 20, 0.8);
  const taken = pressInteract(sim);
  expect(driven(taken).type).toBe('van');
  return sim;
}

/** A Getaway on the test street: the marker on the west pavement, the crew and drop-off up the northbound lane. */
export const GETAWAY = {
  kind: 'getaway',
  marker: { x: -7.6, z: 40 },
  pickup: { x: -3, z: 150 },
  dropOff: { x: -3, z: 260 },
  payout: 500,
} as const;

export interface GetawayOptions {
  readonly seed?: number;
  readonly obstacles?: Obstacle[];
  readonly population?: PopulationOptions;
  readonly money?: number;
}

/** Rosa in her own hatchback at the south end of the test street, with the Getaway on offer. */
export function getawayStreet(options: GetawayOptions = {}): Simulation {
  const sim = newSim({
    seed: options.seed ?? 1,
    save: { ...newSave(), money: options.money ?? 0 },
    layout: street(options.obstacles),
    spawn: { position: { x: -3, z: 0 }, heading: NORTH },
    population: { ambient: false, ...options.population },
    jobs: [GETAWAY],
  });
  hold(sim, NEUTRAL_INPUT, SECOND);
  return sim;
}

/** Drive to the Getaway marker and accept it. */
export function acceptGetaway(sim: Simulation): void {
  driveTo(sim, -3, GETAWAY.marker.z);
  expect(sim.snapshot().interaction).toMatchObject({ kind: 'accept-job', jobKind: 'getaway' });
  pressInteract(sim);
}

/** Drive to the crew and wait for them to pile in. */
export function collectCrew(sim: Simulation): void {
  driveTo(sim, GETAWAY.pickup.x, GETAWAY.pickup.z);
  hold(sim, NEUTRAL_INPUT, 2 * SECOND);
  expect(sim.snapshot().job?.stage).toBe('shake-police');
}

/** A Snatch on the test street: a red muscle car parked at the east kerb, the drop-off up the street. */
export const SNATCH = {
  kind: 'snatch',
  marker: { x: -7.6, z: 40 },
  target: { position: { x: KERB, z: 120 }, heading: NORTH, type: 'muscle', colour: 'red' },
  dropOff: { x: -3, z: 300 },
  payout: 500,
} as const;

/** Rosa in her hatchback at the south end of the test street, with the Snatch on offer. */
export function snatchStreet(options: GetawayOptions = {}): Simulation {
  const sim = newSim({
    seed: options.seed ?? 1,
    save: { ...newSave(), money: options.money ?? 0 },
    layout: street(options.obstacles),
    spawn: { position: { x: -3, z: 0 }, heading: NORTH },
    population: { ambient: false, ...options.population },
    jobs: [SNATCH],
  });
  hold(sim, NEUTRAL_INPUT, SECOND);
  return sim;
}

/** Accept the Snatch, park short of the marked car, walk up and take it. */
export function takeTarget(sim: Simulation): void {
  driveTo(sim, -3, SNATCH.marker.z);
  expect(sim.snapshot().interaction).toMatchObject({ kind: 'accept-job', jobKind: 'snatch' });
  pressInteract(sim);
  driveTo(sim, -3, SNATCH.target.position.z - 14);
  pressInteract(sim);
  goTo(sim, KERB - 2.2, SNATCH.target.position.z, 0.8);
  const taken = pressInteract(sim);
  expect(driven(taken)).toMatchObject({ type: 'muscle', colour: 'red' });
}

/** A Tail on the test street: a yellow hatchback sets off up the northbound lane; she starts beside the marker. */
export const TAIL = {
  kind: 'tail',
  marker: { x: -7.6, z: 2 },
  target: { position: { x: -3, z: 60 }, heading: NORTH, type: 'hatchback', colour: 'yellow' },
  dropOff: { x: -3, z: 380 },
  payout: 400,
} as const;

/** Rosa in her hatchback at the south end of the test street, beside the Tail marker; accepts it. */
export function tailStreet(options: GetawayOptions = {}): Simulation {
  const sim = newSim({
    seed: options.seed ?? 1,
    save: { ...newSave(), money: options.money ?? 0 },
    layout: street(options.obstacles),
    spawn: { position: { x: -3, z: 0 }, heading: NORTH },
    population: { ambient: false, ...options.population },
    jobs: [TAIL],
  });
  hold(sim, NEUTRAL_INPUT, SECOND);
  expect(sim.snapshot().interaction).toMatchObject({ kind: 'accept-job', jobKind: 'tail' });
  pressInteract(sim);
  return sim;
}

/**
 * Follow the Tail's car up the street, holding `gap` metres behind it, until the Job ends or time
 * runs out. Returns every snapshot.
 */
export function follow(sim: Simulation, gap: number, seconds: number): Snapshot[] {
  const out: Snapshot[] = [];
  for (let i = 0; i < seconds * SECOND && sim.snapshot().job; i++) {
    const s = sim.snapshot();
    const car = s.vehicles.find((v) => v.id === s.job?.vehicleId);
    const ahead = car ? car.position.z - s.protagonist.position.z : gap + 20;
    // Match the car's speed, plus a little to close (or open) the gap: a steady tail, no overshoot.
    const desired = Math.max(0, Math.min(25, (car?.speed ?? 0) + 0.4 * (ahead - gap)));
    const speed = s.vehicle?.speed ?? 0;
    const steer = inputToward(s, -3, s.protagonist.position.z + 25, Math.max(0, Math.min(1, (desired - speed) / 3)));
    sim.tick({ ...steer, brake: speed > desired + 1 ? Math.min(1, (speed - desired) / 4) : 0 });
    out.push(sim.snapshot());
  }
  return out;
}
