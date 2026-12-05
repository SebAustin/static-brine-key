import {
  createSimulation,
  openGroundLayout,
  newSave,
  NEUTRAL_INPUT,
  type PlayerInput,
  type Simulation,
  type SimulationOptions,
  type Snapshot,
} from '../../src/sim';

export const THROTTLE: PlayerInput = { ...NEUTRAL_INPUT, throttle: 1 };
export const BRAKE: PlayerInput = { ...NEUTRAL_INPUT, brake: 1 };

/** A huge empty plane with the car at the origin facing +z: room to reach top speed. */
export const OPEN_ROAD: Pick<SimulationOptions, 'layout' | 'spawn'> = {
  layout: openGroundLayout(3000),
  spawn: { position: { x: 0, z: 0 }, heading: 0 },
};

const live: Simulation[] = [];

/** Create a simulation that is disposed automatically after the test (see disposeSims). */
export function newSim(options: Partial<SimulationOptions> = {}): Simulation {
  const sim = createSimulation({ seed: 1, save: newSave(), ...OPEN_ROAD, ...options });
  live.push(sim);
  return sim;
}

/** Free every simulation created by newSim, releasing its WebAssembly physics memory. */
export function disposeSims(): void {
  live.splice(0).forEach((sim) => sim.dispose());
}

/** Signed change in heading from a to b, in (-π, π]. Positive turns toward +x when facing +z. */
export function headingChange(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

/** Feed `input` for `ticks` ticks and return the snapshot after each one. */
export function hold(sim: Simulation, input: PlayerInput, ticks: number): Snapshot[] {
  return Array.from({ length: ticks }, () => {
    sim.tick(input);
    return sim.snapshot();
  });
}

export function last<T>(items: readonly T[]): T {
  const item = items.at(-1);
  if (item === undefined) throw new Error('empty list');
  return item;
}

/** Heading in radians (0 faces +z) from the vehicle's rotation quaternion. */
export function headingOf(snapshot: Snapshot): number {
  const { x, y, z, w } = snapshot.vehicle.rotation;
  return Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x));
}

export function angleBetween(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

export function distance2d(a: Snapshot, b: Snapshot): number {
  return Math.hypot(a.vehicle.position.x - b.vehicle.position.x, a.vehicle.position.z - b.vehicle.position.z);
}
