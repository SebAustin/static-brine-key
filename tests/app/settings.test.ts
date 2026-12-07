import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  DEFAULT_VOLUMES,
  loadSettings,
  readSettings,
  SETTINGS_KEY,
  storeSettings,
  withUrlOverrides,
} from '../../src/app/settings';
import { assignKey, DEFAULT_KEYS, DEFAULT_PAD } from '../../src/input/bindings';

function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

describe('settings', () => {
  it('start with Broadcasts and music on at default volumes, and remember every change', () => {
    const storage = memory();
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    const changed = {
      ...DEFAULT_SETTINGS,
      broadcasts: false,
      volume: { ...DEFAULT_VOLUMES, music: 0.25, rosa: 0 },
      quality: 'low' as const,
      keys: assignKey(DEFAULT_KEYS, 'interact', 0, 'KeyF'),
    };
    storeSettings(storage, changed);
    expect(loadSettings(storage)).toEqual(changed);
  });

  it('fall back field by field for anything unreadable', () => {
    expect(loadSettings(memory({ [SETTINGS_KEY]: 'not json' }))).toEqual(DEFAULT_SETTINGS);
    expect(readSettings({ broadcasts: 'no', music: false })).toEqual({ ...DEFAULT_SETTINGS, music: false });
    // Volumes are clamped to 0..1; a bad one falls back alone.
    expect(readSettings({ volume: { music: 3, broadcasts: -1, effects: 'loud' } }).volume).toEqual({ music: 1, broadcasts: 0, effects: DEFAULT_VOLUMES.effects, rosa: DEFAULT_VOLUMES.rosa, ambience: DEFAULT_VOLUMES.ambience });
    expect(readSettings({ quality: 'ultra' }).quality).toBe('medium');
    // A broken binding falls back to that action's default; Escape can never be stored as one.
    const keys = readSettings({ keys: { throttle: ['KeyI', null], brake: 'S', map: ['Escape', null] } }).keys;
    expect(keys.throttle).toEqual(['KeyI', null]);
    expect(keys.brake).toEqual(DEFAULT_KEYS.brake);
    expect(keys.map).toEqual(DEFAULT_KEYS.map);
    const pad = readSettings({ pad: { pause: { kind: 'button', index: 4 }, map: null, brake: { kind: 'axis', index: 1 } } }).pad;
    expect(pad.pause).toEqual({ kind: 'button', index: 4 });
    expect(pad.map).toBeNull();
    expect(pad.brake).toEqual(DEFAULT_PAD.brake);
    const refusing = { ...memory(), getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(loadSettings(refusing)).toEqual(DEFAULT_SETTINGS);
    expect(() => storeSettings(refusing, DEFAULT_SETTINGS)).not.toThrow();
  });

  it('can be turned off for one visit from the URL, leaving the rest alone', () => {
    expect(withUrlOverrides(DEFAULT_SETTINGS, '?broadcasts=off')).toEqual({ ...DEFAULT_SETTINGS, broadcasts: false });
    expect(withUrlOverrides(DEFAULT_SETTINGS, '?music=off&seed=3')).toEqual({ ...DEFAULT_SETTINGS, music: false });
    const quiet = { ...DEFAULT_SETTINGS, broadcasts: false, music: false };
    expect(withUrlOverrides(quiet, '')).toEqual(quiet);
  });
});

describe('the quality a new player starts on', () => {
  it('is Low without a GPU and Medium with one', async () => {
    const { startingQuality } = await import('../../src/app/settings');
    expect(startingQuality('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe('low');
    expect(startingQuality('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe('low');
    expect(startingQuality('ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Max, Unspecified Version)')).toBe('medium');
    expect(startingQuality('')).toBe('medium');
  });

  it("knows whether the player has chosen one, so their choice is never overridden", async () => {
    const { hasChosenQuality, SETTINGS_KEY } = await import('../../src/app/settings');
    const storage = (value: string | null) => ({ getItem: () => value, setItem: () => undefined, removeItem: () => undefined });
    expect(hasChosenQuality(storage(null))).toBe(false);
    expect(hasChosenQuality(storage('{"music":false}'))).toBe(false);
    expect(hasChosenQuality(storage('not json'))).toBe(false);
    expect(hasChosenQuality(storage('{"quality":"high"}'))).toBe(true);
    expect(SETTINGS_KEY).toBe('static.settings');
  });
});
