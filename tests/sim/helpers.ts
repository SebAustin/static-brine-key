import {
  createSimulation,
  headingOf as quatHeading,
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
/**
 * Pass `layout: undefined` to get the real Brine Key. Test layouts get no ambient population
 * unless they ask for it, so physics tests are not disturbed by passing traffic.
 */
export function newSim(
  options: Omit<Partial<SimulationOptions>, 'layout'> & { layout?: SimulationOptions['layout'] | undefined } = {},
): Simulation {
  const merged = { seed: 1, save: newSave(), ...OPEN_ROAD, ...options };
  const sim = createSimulation(merged.layout === undefined ? (({ layout: _, ...rest }) => rest)(merged) : merged);
  live.push(sim);
  return sim;
}

/** A save on Night 4: every District and Job type is open, so Brine Key tests see the whole island. */
export const FULL_ISLAND = { ...newSave(), night: 4 };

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

/** The vehicle the Protagonist is driving; fails the test if she is on foot. */
export function driven(snapshot: Snapshot) {
  if (!snapshot.vehicle) throw new Error(`expected to be driving at tick ${snapshot.tick}`);
  return snapshot.vehicle;
}

/** Heading in radians (0 faces +z) of the driven vehicle. */
export function headingOf(snapshot: Snapshot): number {
  return quatHeading(driven(snapshot).rotation);
}

/**
 * Steering input that walks or drives toward a point: turn toward it, move once roughly facing it.
 * Steer +1 turns right, which lowers the heading.
 */
export function inputToward(snapshot: Snapshot, x: number, z: number, speed = 1): PlayerInput {
  const { position, heading } = snapshot.protagonist;
  const wanted = Math.atan2(x - position.x, z - position.z);
  const error = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
  return {
    ...NEUTRAL_INPUT,
    steer: Math.max(-1, Math.min(1, -error * 3)),
    throttle: Math.abs(error) < 0.6 ? speed : 0,
  };
}

/** Walk (or drive) toward a point until within `radius`, up to `maxTicks`. Returns the final snapshot. */
export function goTo(sim: Simulation, x: number, z: number, radius = 1.5, maxTicks = 60 * 30): Snapshot {
  for (let i = 0; i < maxTicks; i++) {
    const s = sim.snapshot();
    if (Math.hypot(s.protagonist.position.x - x, s.protagonist.position.z - z) <= radius) return s;
    sim.tick(inputToward(s, x, z));
  }
  return sim.snapshot();
}

export const INTERACT: PlayerInput = { ...NEUTRAL_INPUT, interact: true };

/** Press and release interact (it is edge-triggered). */
export function pressInteract(sim: Simulation): Snapshot {
  sim.tick(INTERACT);
  sim.tick(NEUTRAL_INPUT);
  return sim.snapshot();
}

export function angleBetween(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

export function distance2d(a: Snapshot, b: Snapshot): number {
  return Math.hypot(
    a.protagonist.position.x - b.protagonist.position.x,
    a.protagonist.position.z - b.protagonist.position.z,
  );
}

/** Drive gently to a point and stop there (slows on the approach, brakes to a standstill). */
export function driveTo(sim: Simulation, x: number, z: number, maxTicks = 60 * 40): Snapshot {
  for (let i = 0; i < maxTicks; i++) {
    const s = sim.snapshot();
    const d = Math.hypot(s.protagonist.position.x - x, s.protagonist.position.z - z);
    const speed = s.vehicle?.speed ?? 0;
    if (d < 2.5) {
      if (Math.abs(speed) < 0.3) return s;
      sim.tick({ ...NEUTRAL_INPUT, brake: speed > 0 ? 1 : 0 });
      continue;
    }
    const pace = d > 25 ? 0.5 : 0.18;
    const toward = inputToward(s, x, z, speed > (d > 25 ? 10 : 3) ? 0 : pace);
    sim.tick({ ...toward, brake: speed > (d > 25 ? 12 : 4) ? 0.6 : 0 });
  }
  return sim.snapshot();
}
