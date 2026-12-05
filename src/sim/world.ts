import { NIGHT_SECONDS, TICK_SECONDS } from './constants';
import type { Incident } from './incident';
import type { PlayerInput } from './input';
import { stepProbe, type ProbeState } from './probe';
import { randomInRange, seedRng } from './rng';

/** The complete, immutable state of a Night. Each tick produces a new WorldState. */
export interface WorldState {
  readonly tick: number;
  readonly night: number;
  readonly rngState: number;
  readonly probe: ProbeState;
  /** Incidents produced since the facade last drained them. */
  readonly pendingIncidents: readonly Incident[];
}

const SPAWN_RADIUS = 20;

export function createWorld(seed: number, night: number): WorldState {
  const x = randomInRange(seedRng(seed), -SPAWN_RADIUS, SPAWN_RADIUS);
  const z = randomInRange(x.state, -SPAWN_RADIUS, SPAWN_RADIUS);
  return {
    tick: 0,
    night,
    rngState: z.state,
    probe: { position: { x: x.value, z: z.value }, heading: 0, speed: 0 },
    pendingIncidents: [],
  };
}

/** Pure: the same state and input always produce the same next state. */
export function stepWorld(world: WorldState, input: PlayerInput): WorldState {
  return {
    ...world,
    tick: world.tick + 1,
    probe: stepProbe(world.probe, input),
  };
}

export function elapsedSeconds(world: WorldState): number {
  return world.tick * TICK_SECONDS;
}

/** 0 at dusk, 1 at dawn. */
export function nightProgress(world: WorldState): number {
  return Math.min(1, elapsedSeconds(world) / NIGHT_SECONDS);
}
