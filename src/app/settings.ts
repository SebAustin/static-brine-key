import { DEFAULT_KEYS, DEFAULT_PAD, readKeyBindings, readPadBindings, type KeyBindings, type PadBindings } from '../input/bindings';
import type { SaveStorage } from './save-store';

/** The five volume channels, each 0 (silent) to 1 (full). */
export const VOLUME_CHANNELS = ['music', 'broadcasts', 'effects', 'rosa', 'ambience'] as const;
export type VolumeChannel = (typeof VOLUME_CHANNELS)[number];
export type Volumes = Readonly<Record<VolumeChannel, number>>;

export const VOLUME_LABELS: Readonly<Record<VolumeChannel, string>> = {
  music: 'Music',
  broadcasts: 'Broadcasts (Dex, Dawn News)',
  effects: 'Effects',
  rosa: 'Rosa',
  ambience: 'Ambience (surf, wind, the town)',
};

export const QUALITY_LEVELS = ['low', 'medium', 'high'] as const;
export type Quality = (typeof QUALITY_LEVELS)[number];

/** Player options kept between visits. */
export interface Settings {
  /** Dex Marlow's segments during the Night. Off leaves music only. */
  readonly broadcasts: boolean;
  /** The Undertow's music. */
  readonly music: boolean;
  readonly volume: Volumes;
  readonly quality: Quality;
  readonly keys: KeyBindings;
  readonly pad: PadBindings;
}

export const SETTINGS_KEY = 'static.settings';
export const DEFAULT_VOLUMES: Volumes = { music: 0.7, broadcasts: 1, effects: 0.8, rosa: 1, ambience: 0.7 };
export const DEFAULT_SETTINGS: Settings = {
  broadcasts: true,
  music: true,
  volume: DEFAULT_VOLUMES,
  quality: 'medium',
  keys: DEFAULT_KEYS,
  pad: DEFAULT_PAD,
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

function readVolumes(raw: unknown): Volumes {
  const stored = record(raw);
  const out = {} as Record<VolumeChannel, number>;
  VOLUME_CHANNELS.forEach((channel) => {
    const v = stored[channel];
    out[channel] = typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUMES[channel];
  });
  return out;
}

/** Settings from stored data: every field is checked, and anything unreadable is its default. */
export function readSettings(raw: unknown): Settings {
  const stored = record(raw);
  return {
    broadcasts: typeof stored.broadcasts === 'boolean' ? stored.broadcasts : DEFAULT_SETTINGS.broadcasts,
    music: typeof stored.music === 'boolean' ? stored.music : DEFAULT_SETTINGS.music,
    volume: readVolumes(stored.volume),
    quality: QUALITY_LEVELS.includes(stored.quality as Quality) ? (stored.quality as Quality) : DEFAULT_SETTINGS.quality,
    keys: readKeyBindings(stored.keys),
    pad: readPadBindings(stored.pad),
  };
}

/**
 * Software rendering (no GPU: a virtual machine, a blocked driver, a CI runner) draws every pixel
 * on the processor, so shadows and reflections cost it far more than a real GPU.
 */
const SOFTWARE_RENDERERS = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/** The quality to start on for a player who has never chosen one, given the WebGL renderer's name. */
export function startingQuality(rendererName: string): Quality {
  return SOFTWARE_RENDERERS.test(rendererName) ? 'low' : DEFAULT_SETTINGS.quality;
}

/** Whether the player has a stored quality choice of their own. */
export function hasChosenQuality(storage: SaveStorage): boolean {
  try {
    return QUALITY_LEVELS.includes(record(JSON.parse(storage.getItem(SETTINGS_KEY) ?? '{}')).quality as Quality);
  } catch {
    return false;
  }
}

/** Stored settings over the defaults; anything unreadable counts as the default. */
export function loadSettings(storage: SaveStorage): Settings {
  try {
    return readSettings(JSON.parse(storage.getItem(SETTINGS_KEY) ?? '{}'));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function storeSettings(storage: SaveStorage, settings: Settings): void {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Private mode or a full quota: the choice lasts this visit only.
  }
}

/** `?ambience=off` silences the ambient sound bed for one visit (tests, filming). */
export function ambienceWanted(search: string): boolean {
  return new URLSearchParams(search).get('ambience') !== 'off';
}

/** `?broadcasts=off` and `?music=off` override the stored choice for one visit (tests, filming). */
export function withUrlOverrides(settings: Settings, search: string): Settings {
  const params = new URLSearchParams(search);
  return {
    ...settings,
    broadcasts: params.get('broadcasts') === 'off' ? false : settings.broadcasts,
    music: params.get('music') === 'off' ? false : settings.music,
  };
}
