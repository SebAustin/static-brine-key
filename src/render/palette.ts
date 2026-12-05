import { Color } from 'three';

/** Brine Key's colour grade across a Night: dusk pink, deep teal night, pale dawn. */
const DUSK = new Color('#f08a7e');
const NIGHT = new Color('#0f2a3a');
const DAWN = new Color('#f6c9a0');

export function skyColour(nightProgress: number, out: Color): Color {
  const p = Math.min(1, Math.max(0, nightProgress));
  if (p < 0.15) return out.copy(DUSK).lerp(NIGHT, p / 0.15);
  if (p > 0.85) return out.copy(NIGHT).lerp(DAWN, (p - 0.85) / 0.15);
  return out.copy(NIGHT);
}
