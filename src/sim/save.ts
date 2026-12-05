/** Progress that persists between Nights. Stored by the presentation layer, owned by the simulation. */
export interface Save {
  readonly version: 1;
  /** The Night about to be played, starting at 1. */
  readonly night: number;
  readonly money: number;
}

export function newSave(): Save {
  return { version: 1, night: 1, money: 0 };
}

/** Saves come from browser storage, which the player can edit: never trust them. */
export function assertValidSave(save: Save): void {
  if (save.version !== 1) throw new Error(`Unsupported save version: ${String(save.version)}`);
  if (!Number.isInteger(save.night) || save.night < 1) {
    throw new Error(`Invalid save: night must be an integer >= 1, got ${String(save.night)}`);
  }
  if (!Number.isFinite(save.money)) throw new Error('Invalid save: money must be a finite number');
}
