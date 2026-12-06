import { parseSave, type Save } from '../sim';

/** Where progress lives in the browser. One save slot. */
export const SAVE_KEY = 'static.save';

/** The subset of the Storage API the store needs (so tests can pass a fake). */
export type SaveStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The stored save, or null if there is none or it cannot be trusted (then the title offers a new game). */
export function loadSave(storage: SaveStorage): Save | null {
  try {
    const raw = storage.getItem(SAVE_KEY);
    return raw === null ? null : parseSave(JSON.parse(raw));
  } catch {
    // Unreadable storage or broken JSON: treat as no save rather than crash the title screen.
    return null;
  }
}

/** Store progress. Returns false if the browser refused (private mode, full quota): the game goes on. */
export function storeSave(storage: SaveStorage, save: Save): boolean {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(storage: SaveStorage): void {
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    // Nothing stored, or storage unavailable: either way there is no save now.
  }
}
