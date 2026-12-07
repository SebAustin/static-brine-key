import { Color } from 'three';

/**
 * Brine Key's colour grade across a Night. A Night opens on a sunset in hot pinks and corals,
 * sinks into deep teal with the neon at full strength, and closes on a pale peach dawn. Every
 * light, the fog and the glow of signs and windows follow this one clock.
 */
export interface Grade {
  /** The sky, and the fog that fades distant buildings into it. */
  readonly sky: string;
  /** Hemisphere light: from above, from the ground, and how strong. */
  readonly skyLight: string;
  readonly groundLight: string;
  readonly ambient: number;
  /** The low sun (or the moon at night). */
  readonly sun: string;
  readonly sunIntensity: number;
  /** 0 by day, 1 at the dead of night: neon, lit windows and street lamps glow by this much. */
  readonly glow: number;
  /** Where the fog starts and is complete, in metres: the night closes in. */
  readonly fogNear: number;
  readonly fogFar: number;
}

/** The grade's key moments, as fractions of the Night. Between two keys it blends smoothly. */
interface Key {
  readonly at: number;
  readonly sky: string;
  readonly skyLight: string;
  readonly groundLight: string;
  readonly ambient: number;
  readonly sun: string;
  readonly sunIntensity: number;
  readonly glow: number;
  readonly fogNear: number;
  readonly fogFar: number;
}

const KEYS: readonly Key[] = [
  // Sunset: hot pink sky, coral sun, the neon just flickering on.
  { at: 0, sky: '#f2789a', skyLight: '#ffd0c4', groundLight: '#4a2f4f', ambient: 1.5, sun: '#ff9a6b', sunIntensity: 1.5, glow: 0.25, fogNear: 140, fogFar: 560 },
  // Dusk: violet into teal.
  { at: 0.1, sky: '#5b3f78', skyLight: '#c6a6e0', groundLight: '#2a2440', ambient: 1.25, sun: '#ff7aa8', sunIntensity: 0.9, glow: 0.7, fogNear: 120, fogFar: 520 },
  // Night: deep teal, cool moonlight, the neon at full strength.
  { at: 0.2, sky: '#0f2a3a', skyLight: '#7fc8d6', groundLight: '#1a1f33', ambient: 1.1, sun: '#9fd8ff', sunIntensity: 0.55, glow: 1, fogNear: 100, fogFar: 480 },
  { at: 0.8, sky: '#0f2a3a', skyLight: '#7fc8d6', groundLight: '#1a1f33', ambient: 1.1, sun: '#9fd8ff', sunIntensity: 0.55, glow: 1, fogNear: 100, fogFar: 480 },
  // Before dawn: the sky greys toward teal-blue.
  { at: 0.9, sky: '#3d6a80', skyLight: '#b5dbe0', groundLight: '#283548', ambient: 1.25, sun: '#ffc6a8', sunIntensity: 0.8, glow: 0.6, fogNear: 120, fogFar: 520 },
  // Dawn: pale peach, the neon switching off.
  { at: 1, sky: '#f6c9a0', skyLight: '#fff1e0', groundLight: '#5a4a52', ambient: 1.5, sun: '#ffd6a8', sunIntensity: 1.4, glow: 0.1, fogNear: 160, fogFar: 600 },
];

const from = new Color();
const to = new Color();
const mix = (a: string, b: string, t: number): string => `#${from.set(a).lerp(to.set(b), t).getHexString()}`;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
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
    skyLight: mix(a.skyLight, b.skyLight, t),
    groundLight: mix(a.groundLight, b.groundLight, t),
    ambient: lerp(a.ambient, b.ambient, t),
    sun: mix(a.sun, b.sun, t),
    sunIntensity: lerp(a.sunIntensity, b.sunIntensity, t),
    glow: lerp(a.glow, b.glow, t),
    fogNear: lerp(a.fogNear, b.fogNear, t),
    fogFar: lerp(a.fogFar, b.fogFar, t),
  };
}

/** The sky colour alone (kept for callers that only need the background). */
export function skyColour(nightProgress: number, out: Color): Color {
  return out.set(gradeAt(nightProgress).sky);
}
