import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, SETTINGS_KEY, storeSettings, withUrlOverrides } from '../../src/app/settings';

function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

describe('settings', () => {
  it('start with Broadcasts and music on, and remember a change', () => {
    const storage = memory();
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    storeSettings(storage, { broadcasts: false, music: true });
    expect(loadSettings(storage)).toEqual({ broadcasts: false, music: true });
  });

  it('fall back to the defaults for anything unreadable', () => {
    expect(loadSettings(memory({ [SETTINGS_KEY]: 'not json' }))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memory({ [SETTINGS_KEY]: '{"broadcasts":"no","music":false}' }))).toEqual({ broadcasts: true, music: false });
    const refusing = { ...memory(), getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(loadSettings(refusing)).toEqual(DEFAULT_SETTINGS);
    expect(() => storeSettings(refusing, DEFAULT_SETTINGS)).not.toThrow();
  });

  it('can be turned off for one visit from the URL', () => {
    expect(withUrlOverrides(DEFAULT_SETTINGS, '?broadcasts=off')).toEqual({ broadcasts: false, music: true });
    expect(withUrlOverrides(DEFAULT_SETTINGS, '?music=off&seed=3')).toEqual({ broadcasts: true, music: false });
    expect(withUrlOverrides({ broadcasts: false, music: false }, '')).toEqual({ broadcasts: false, music: false });
  });
});
