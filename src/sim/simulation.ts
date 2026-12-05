import type { Incident } from './incident';
import { sanitizeInput, type PlayerInput } from './input';
import type { ProbeState } from './probe';
import { assertValidSave, type Save } from './save';
import { createWorld, elapsedSeconds, nightProgress, stepWorld, type WorldState } from './world';

/** What the presentation layer (and tests) may read about the world after a tick. */
export interface Snapshot {
  readonly tick: number;
  readonly night: number;
  readonly elapsedSeconds: number;
  /** 0 at dusk, 1 at dawn. */
  readonly nightProgress: number;
  readonly probe: ProbeState;
}

/** What a finished Night hands back: the save for the next Night and every Incident not yet drained. */
export interface NightResult {
  readonly save: Save;
  readonly incidents: readonly Incident[];
}

export interface SimulationOptions {
  readonly seed: number;
  readonly save: Save;
}

/**
 * The single public interface of the simulation core (ADR-0005) and the main test seam.
 * Everything the game does must be reachable through these five operations.
 */
export interface Simulation {
  /** Advance the world by one fixed tick using this tick's player input. */
  tick(input: PlayerInput): void;
  /** An immutable view of the world as of the last tick. */
  snapshot(): Snapshot;
  /** Incidents produced since the previous drain, oldest first. */
  drainIncidents(): readonly Incident[];
  /**
   * Finish the Night. Returns the save for the next Night plus any Incidents not yet drained,
   * so nothing from the final ticks is lost. Only snapshot() may be called afterwards.
   */
  endNight(): NightResult;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function toSnapshot(world: WorldState): Snapshot {
  return deepFreeze({
    tick: world.tick,
    night: world.night,
    elapsedSeconds: elapsedSeconds(world),
    nightProgress: nightProgress(world),
    probe: world.probe,
  });
}

export function createSimulation({ seed, save }: SimulationOptions): Simulation {
  if (!Number.isFinite(seed)) throw new Error(`Invalid seed: ${String(seed)}`);
  assertValidSave(save);
  // Defensive copy: the caller may mutate their object after handing it over.
  const startingSave: Save = Object.freeze({ ...save });

  let world = createWorld(seed, startingSave.night);
  let current = toSnapshot(world);
  let ended = false;

  const assertRunning = (): void => {
    if (ended) throw new Error('This Night has ended; start a new simulation.');
  };

  return {
    tick(input) {
      assertRunning();
      world = stepWorld(world, sanitizeInput(input));
      current = toSnapshot(world);
    },
    snapshot() {
      return current;
    },
    drainIncidents() {
      assertRunning();
      const drained = deepFreeze([...world.pendingIncidents]);
      world = { ...world, pendingIncidents: [] };
      return drained;
    },
    endNight() {
      assertRunning();
      const incidents = deepFreeze([...world.pendingIncidents]);
      world = { ...world, pendingIncidents: [] };
      ended = true;
      const nextSave: Save = { ...startingSave, night: startingSave.night + 1 };
      assertValidSave(nextSave);
      return deepFreeze({ save: nextSave, incidents });
    },
  };
}
