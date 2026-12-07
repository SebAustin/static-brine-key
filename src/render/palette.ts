import { Color } from 'three';

/**
 * Brine Key's colour grade across a Night, taken from a Gulf Coast town (ADR-0007). A Night opens
 * on an orange sun in salt haze, sinks to a near-black sky over sodium-lit streets, and closes on
 * a pale peach dawn. Every light, the sky, the fog and the glow of signs and windows follow this
 * one clock.
 */
export interface Grade {
  /** The sky at the horizon, and the fog that fades distant buildings into it. */
  readonly sky: string;
  /** The sky overhead. */
  readonly zenith: string;
  /** Hemisphere light: from above, from the ground, and how strong. */
  readonly skyLight: string;
  readonly groundLight: string;
  readonly ambient: number;
  /** The low sun (or the moon at night). */
  readonly sun: string;
  readonly sunIntensity: number;
  /** Unit direction from the ground toward the sun or moon. */
  readonly sunFrom: readonly [number, number, number];
  /** 0 by day, 1 at the dead of night: neon, lit windows and street lamps glow by this much. */
  readonly glow: number;
  /** Where the fog starts and is complete, in metres: the night closes in. */
  readonly fogNear: number;
  readonly fogFar: number;
}

/** The grade's key moments, as fractions of the Night. Between two keys it blends smoothly. */
interface Key extends Grade {
  readonly at: number;
}

// Compass for `sunFrom`: -x is west (where the sun sets over the bay), +x east.
const KEYS: readonly Key[] = [
  // Sunset: a low orange sun in salt haze, dusty blue overhead.
  { at: 0, sky: '#e2a57c', zenith: '#5f7fa3', skyLight: '#c3cbd9', groundLight: '#6b5d50', ambient: 1.25, sun: '#ffb27a', sunIntensity: 2.4, sunFrom: [-0.86, 0.3, -0.4], glow: 0.25, fogNear: 140, fogFar: 560 },
  // Dusk: the haze goes mauve and the lamps come on.
  { at: 0.1, sky: '#8f7078', zenith: '#2c3a5a', skyLight: '#8f95ad', groundLight: '#4a403c', ambient: 1.1, sun: '#e79a86', sunIntensity: 0.9, sunFrom: [-0.8, 0.5, -0.33], glow: 0.7, fogNear: 120, fogFar: 520 },
  // Night: a near-black sky with the town's sodium glow on the horizon, and a pale moon.
  { at: 0.2, sky: '#322c29', zenith: '#080d18', skyLight: '#8493b3', groundLight: '#6b5642', ambient: 1.9, sun: '#b9c8e2', sunIntensity: 1.2, sunFrom: [0.35, 0.8, 0.48], glow: 1, fogNear: 100, fogFar: 480 },
  { at: 0.8, sky: '#322c29', zenith: '#080d18', skyLight: '#8493b3', groundLight: '#6b5642', ambient: 1.9, sun: '#b9c8e2', sunIntensity: 1.2, sunFrom: [0.35, 0.8, 0.48], glow: 1, fogNear: 100, fogFar: 480 },
  // Before dawn: grey-blue seeps up from the Gulf.
  { at: 0.9, sky: '#5c6c80', zenith: '#1c2a44', skyLight: '#8b9bb3', groundLight: '#3f3d40', ambient: 1.1, sun: '#f0c4a6', sunIntensity: 0.9, sunFrom: [0.8, 0.45, 0.38], glow: 0.6, fogNear: 120, fogFar: 520 },
  // Dawn: pale peach haze, the lamps switching off.
  { at: 1, sky: '#e3b78f', zenith: '#6c8fb4', skyLight: '#cfd6e2', groundLight: '#6b6056', ambient: 1.1, sun: '#ffd3a6', sunIntensity: 2.0, sunFrom: [0.88, 0.28, 0.38], glow: 0.1, fogNear: 160, fogFar: 600 },
];

const from = new Color();
const to = new Color();
const mix = (a: string, b: string, t: number): string => `#${from.set(a).lerp(to.set(b), t).getHexString()}`;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** A unit vector `t` of the way from `a` to `b`. */
function towards(a: readonly [number, number, number], b: readonly [number, number, number], t: number): [number, number, number] {
  const v = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)] as const;
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}
/** Ease in and out, so the light never visibly "turns a corner" at a key. */
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** The grade `nightProgress` (0 at dusk, 1 at dawn) of the way through a Night. */
export function gradeAt(nightProgress: number): Grade {
  const p = Number.isFinite(nightProgress) ? Math.min(1, Math.max(0, nightProgress)) : 0;
  const next = KEYS.findIndex((key) => key.at >= p);
  const b = KEYS[Math.max(0, next)]!;
  const a = KEYS[Math.max(0, next - 1)]!;
  const t = b.at === a.at ? 0 : smooth((p - a.at) / (b.at - a.at));
  return {
    sky: mix(a.sky, b.sky, t),
    zenith: mix(a.zenith, b.zenith, t),
    skyLight: mix(a.skyLight, b.skyLight, t),
    groundLight: mix(a.groundLight, b.groundLight, t),
    ambient: lerp(a.ambient, b.ambient, t),
    sun: mix(a.sun, b.sun, t),
    sunIntensity: lerp(a.sunIntensity, b.sunIntensity, t),
    sunFrom: towards(a.sunFrom, b.sunFrom, t),
    glow: lerp(a.glow, b.glow, t),
    fogNear: lerp(a.fogNear, b.fogNear, t),
    fogFar: lerp(a.fogFar, b.fogFar, t),
  };
}

/** The sky colour alone (kept for callers that only need the background). */
export function skyColour(nightProgress: number, out: Color): Color {
  return out.set(gradeAt(nightProgress).sky);
}
