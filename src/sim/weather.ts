import { nextRandom, randomInRange, seedRng } from './rng';

/**
 * A Night's Weather (see GLOSSARY.md): clear, haze, or a squall that passes through for part of
 * the Night. It is fixed by the seed and the Night's number before the Night begins, and it is a
 * fact Broadcasts may mention. It changes nothing about how vehicles handle, what the police do or
 * what Witnesses see: nothing else in the simulation reads it.
 */
export const WEATHER_KINDS = ['clear', 'haze', 'squall'] as const;
export type WeatherKind = (typeof WEATHER_KINDS)[number];

export interface Weather {
  readonly kind: WeatherKind;
  /** When the squall is overhead, as fractions of the Night; null on any other Night. */
  readonly squall: { readonly from: number; readonly to: number } | null;
}

/** Out of every hundred Nights: this many are clear, this many hazy, and the rest see a squall. */
const CLEAR_SHARE = 0.45;
const HAZE_SHARE = 0.3;
/** A squall arrives after dusk has gone and is over before dawn breaks. */
const SQUALL_EARLIEST = 0.2;
const SQUALL_LATEST = 0.55;
const SQUALL_SHORTEST = 0.15;
const SQUALL_LONGEST = 0.3;
/** The rain builds and dies away over this much of the Night at each end of the squall. */
const SQUALL_EDGE = 0.03;

/** A chosen squall lasts the whole Night, so a test or a camera never has to wait for the rain. */
const ALL_NIGHT = { from: -1, to: 2 } as const;

/** The Weather of a Night whose kind is chosen (tests, filming) rather than drawn from the seed. */
export function weatherOf(kind: WeatherKind): Weather {
  return { kind, squall: kind === 'squall' ? ALL_NIGHT : null };
}

/** The Weather for `night` of the game seeded with `seed`. The same two numbers always give the same sky. */
export function weatherFor(seed: number, night: number): Weather {
  // A generator of its own, so drawing the Weather takes nothing from the Night's other randomness.
  const start = seedRng(Math.trunc(seed) * 7919 + Math.trunc(night) * 104729 + 0x5eed);
  const roll = nextRandom(start);
  if (roll.value < CLEAR_SHARE) return weatherOf('clear');
  if (roll.value < CLEAR_SHARE + HAZE_SHARE) return weatherOf('haze');
  const from = randomInRange(roll.state, SQUALL_EARLIEST, SQUALL_LATEST);
  const length = randomInRange(from.state, SQUALL_SHORTEST, SQUALL_LONGEST);
  return { kind: 'squall', squall: { from: from.value, to: from.value + length.value } };
}

/** How hard it is raining `nightProgress` of the way through the Night: 0 dry, 1 the squall at its height. */
export function rainAt(weather: Weather, nightProgress: number): number {
  const squall = weather.squall;
  if (!squall || !Number.isFinite(nightProgress)) return 0;
  const rising = (nightProgress - squall.from) / SQUALL_EDGE;
  const falling = (squall.to - nightProgress) / SQUALL_EDGE;
  return Math.min(1, Math.max(0, Math.min(rising, falling)));
}
