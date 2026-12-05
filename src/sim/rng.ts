/**
 * Seeded pseudo-random generator (mulberry32). All randomness in the simulation
 * must come from here so that a seed plus an input sequence fully determines a Night.
 * The generator state is a plain number, so it can live inside immutable world state.
 */
export interface RngStep {
  readonly value: number;
  readonly state: number;
}

export function seedRng(seed: number): number {
  return Math.trunc(seed) >>> 0;
}

export function nextRandom(state: number): RngStep {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, state: next };
}

export function randomInRange(state: number, min: number, max: number): RngStep {
  const step = nextRandom(state);
  return { value: min + step.value * (max - min), state: step.state };
}
