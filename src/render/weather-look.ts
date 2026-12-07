import { Color } from 'three';
import type { Weather } from '../sim';
import type { Grade } from './palette';

/**
 * How the Night's Weather looks. The simulation says what the Weather is and how hard it is
 * raining; this turns that into what the eye sees: how thick the air is, how much rain is falling
 * and how wet the roads are. Presentation only (the simulation never reads any of it).
 */
export interface WeatherLook {
  /** 0 clear air to 1 thick haze: fog closes in, lights wear halos, the sky goes flat. */
  readonly haze: number;
  /** 0 dry to 1 the squall at its height. */
  readonly rain: number;
  /** 0 dry roads to 1 standing water. Roads stay wet for a while after the rain stops. */
  readonly wet: number;
}

export const CLEAR_LOOK: WeatherLook = { haze: 0, rain: 0, wet: 0 };

/** The air on a squall Night is heavy even before the rain arrives. */
const SQUALL_NIGHT_HAZE = 0.35;
/** Roads dry out over this much of the Night after a squall has passed. */
const DRYING = 0.08;

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

export function weatherLook(weather: Weather, rain: number, nightProgress: number): WeatherLook {
  const falling = clamp01(rain);
  if (weather.kind === 'haze') return { haze: 1, rain: 0, wet: 0 };
  if (weather.kind !== 'squall' || !weather.squall) return CLEAR_LOOK;
  const since = nightProgress - weather.squall.to;
  const drying = since > 0 ? clamp01(1 - since / DRYING) : 0;
  return { haze: SQUALL_NIGHT_HAZE + (1 - SQUALL_NIGHT_HAZE) * falling, rain: falling, wet: Math.max(falling, drying) };
}

const from = new Color();
const to = new Color();
const blend = (a: string, b: string, t: number): string => `#${from.set(a).lerp(to.set(b), t).getHexString()}`;

/** `grade` as it looks through this Weather: nearer fog, a flatter and greyer sky, a weaker sun or moon. */
export function weathered(grade: Grade, look: WeatherLook): Grade {
  if (look.haze <= 0) return grade;
  // Cloud and haze take the colour out of the sky and pull the overhead colour down to the horizon's.
  const grey = blend(grade.sky, '#6f7479', 0.25 * look.haze * (1 - grade.glow) + 0.1 * look.rain);
  // At night the thick air is lit from below by the town: it glows a dull sodium brown instead of going black.
  const overcast = blend(grey, '#6b5644', 0.45 * look.haze * grade.glow);
  return {
    ...grade,
    sky: overcast,
    zenith: blend(grade.zenith, overcast, 0.75 * look.haze),
    sunIntensity: grade.sunIntensity * (1 - 0.45 * look.haze - 0.3 * look.rain),
    fogNear: grade.fogNear * (1 - 0.85 * look.haze),
    fogFar: grade.fogFar * (1 - 0.62 * look.haze),
  };
}
