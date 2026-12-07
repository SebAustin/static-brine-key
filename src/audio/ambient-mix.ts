import type { District, WorldLayout } from '../sim';

/**
 * What Brine Key sounds like from where Rosa is. This is the whole decision: given where she is
 * and what she is doing, how loud is each ambient voice. It makes no sound itself (ambience.ts
 * does), so it can be tested without audio.
 */
export interface AmbientScene {
  /** The District she is in, or null out on the water's edge beyond them all. */
  readonly district: District | null;
  /** Metres to the nearest water. */
  readonly shore: number;
  readonly driving: boolean;
  /** Metres per second, on foot or at the wheel. */
  readonly speed: number;
  /** 0 at dusk, 1 at dawn. */
  readonly nightProgress: number;
  /** 0 dry to 1 the squall at its height. */
  readonly rain?: number;
}

/** Each ambient voice's level, 0 (silent) to 1 (full). */
export interface AmbientMix {
  readonly surf: number;
  readonly wind: number;
  readonly traffic: number;
  readonly insects: number;
  readonly gulls: number;
  readonly horn: number;
  /** Rain on the road, the roofs and the car. */
  readonly rain: number;
  /** 0 in the open air to 1 shut inside a vehicle: how much of the top end is lost. */
  readonly muffle: number;
}

export const SILENT: AmbientMix = { surf: 0, wind: 0, traffic: 0, insects: 0, gulls: 0, horn: 0, rain: 0, muffle: 0 };

/** Surf is at full strength on the shore and gone this far inland, in metres. */
export const SURF_REACH = 140;
/** Road speed at which the wind past the car is at its loudest, in metres per second. */
const WIND_FULL_SPEED = 32;

/** How much of each voice a District has, before the shore, the hour and her speed are counted. */
const CHARACTER: Readonly<Record<District, { wind: number; traffic: number; insects: number; gulls: number; horn: number }>> = {
  // The working harbour: gulls over the docks, a ship somewhere out in the channel.
  marina: { wind: 0.35, traffic: 0.35, insects: 0.15, gulls: 1, horn: 1 },
  // The seawall strip: the town's traffic never quite stops.
  'motel-strip': { wind: 0.3, traffic: 1, insects: 0.1, gulls: 0.5, horn: 0.3 },
  // Open water on both sides: mostly wind.
  causeway: { wind: 1, traffic: 0.45, insects: 0, gulls: 0.6, horn: 0.7 },
  // Scrub and marsh: the insects have it to themselves.
  backroads: { wind: 0.4, traffic: 0.1, insects: 1, gulls: 0.15, horn: 0.15 },
};
const NOWHERE = { wind: 0.6, traffic: 0.1, insects: 0.2, gulls: 0.5, horn: 0.5 };

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** 1 in the dead of night, 0 at dusk and dawn: gulls roost, insects sing. */
export function darkness(nightProgress: number): number {
  const p = clamp01(nightProgress);
  return clamp01(Math.min(p, 1 - p) / 0.15);
}

export function ambientMix(scene: AmbientScene): AmbientMix {
  const character = scene.district ? CHARACTER[scene.district] : NOWHERE;
  const nearShore = 1 - clamp01(scene.shore / SURF_REACH);
  const dark = darkness(scene.nightProgress);
  const rain = clamp01(scene.rain ?? 0);
  const rush = scene.driving ? clamp01(Math.abs(scene.speed) / WIND_FULL_SPEED) : 0;
  return {
    // Squared: surf fades quickly as she leaves the water behind.
    surf: nearShore * nearShore,
    // The District's own breeze, plus the air past the car at speed.
    wind: clamp01(character.wind * 0.6 + rush * 0.7 + rain * 0.35),
    // The town quietens in the small hours, but never falls silent.
    traffic: character.traffic * (1 - 0.4 * dark),
    // Rain silences the insects and sends the gulls to shelter.
    insects: character.insects * (0.35 + 0.65 * dark) * (1 - 0.8 * rain),
    // Gulls are birds of the shore and of daylight.
    gulls: character.gulls * (0.3 + 0.7 * nearShore) * (1 - 0.85 * dark) * (1 - rain),
    horn: character.horn,
    rain,
    muffle: scene.driving ? 1 : 0,
  };
}

/** Metres from (x, z) to the nearest water: a channel or lagoon inside the island, or the sea round it. */
export function shoreDistance(layout: WorldLayout, x: number, z: number): number {
  const toSea = Math.max(0, Math.min(layout.bounds.halfX - Math.abs(x), layout.bounds.halfZ - Math.abs(z)));
  return layout.water.reduce((nearest, rect) => {
    const dx = Math.max(rect.minX - x, 0, x - rect.maxX);
    const dz = Math.max(rect.minZ - z, 0, z - rect.maxZ);
    return Math.min(nearest, Math.hypot(dx, dz));
  }, toSea);
}
