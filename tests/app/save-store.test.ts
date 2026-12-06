import { describe, expect, it } from 'vitest';
import { clearSave, loadSave, SAVE_KEY, storeSave, type SaveStorage } from '../../src/app/save-store';
import { newSave } from '../../src/sim';

function memory(): SaveStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('save store', () => {
  it('round-trips a save', () => {
    const store = memory();
    const save = { ...newSave(), night: 3, money: 420 };
    expect(storeSave(store, save)).toBe(true);
    expect(loadSave(store)).toEqual(save);
    clearSave(store);
    expect(loadSave(store)).toBeNull();
  });

  it('treats corrupt or tampered data as no save', () => {
    const store = memory();
    store.data.set(SAVE_KEY, '{not json');
    expect(loadSave(store)).toBeNull();
    store.data.set(SAVE_KEY, JSON.stringify({ ...newSave(), money: 'lots' }));
    expect(loadSave(store)).toBeNull();
  });

  it('keeps playing when the browser refuses to store', () => {
    const refusing: SaveStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(storeSave(refusing, newSave())).toBe(false);
    expect(loadSave(refusing)).toBeNull();
    expect(() => clearSave(refusing)).not.toThrow();
  });
});
