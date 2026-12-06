import type { SaveStorage } from './save-store';

/** Player options kept between visits (more arrive with ticket 18). */
export interface Settings {
  /** Dex Marlow's segments during the Night. Off leaves music only. */
  readonly broadcasts: boolean;
  /** The Undertow's music. */
  readonly music: boolean;
}

export const SETTINGS_KEY = 'static.settings';
export const DEFAULT_SETTINGS: Settings = { broadcasts: true, music: true };

/** Stored settings over the defaults; anything unreadable counts as the default. */
export function loadSettings(storage: SaveStorage): Settings {
  try {
    const raw: unknown = JSON.parse(storage.getItem(SETTINGS_KEY) ?? '{}');
    const stored = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    return {
      broadcasts: typeof stored.broadcasts === 'boolean' ? stored.broadcasts : DEFAULT_SETTINGS.broadcasts,
      music: typeof stored.music === 'boolean' ? stored.music : DEFAULT_SETTINGS.music,
    };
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

/** `?broadcasts=off` and `?music=off` override the stored choice for one visit (tests, filming). */
export function withUrlOverrides(settings: Settings, search: string): Settings {
  const params = new URLSearchParams(search);
  return {
    broadcasts: params.get('broadcasts') === 'off' ? false : settings.broadcasts,
    music: params.get('music') === 'off' ? false : settings.music,
  };
}
