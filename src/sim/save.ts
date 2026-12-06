/** Vehicle upgrades she can buy for her own car between Nights. */
export interface Upgrades {
  /** A tuned engine: more power and a higher top speed. */
  readonly engine: boolean;
  /** A reinforced frame: crashes do less damage. */
  readonly armour: boolean;
}

export type Ending = 'repaid' | 'failed';

/** Progress that persists between Nights. Stored by the presentation layer, owned by the simulation. */
export interface Save {
  readonly version: 2;
  /** The Night about to be played, starting at 1. Free Nights keep counting. */
  readonly night: number;
  readonly money: number;
  /** What is still owed on The Debt. */
  readonly debt: number;
  /** Set once the story is over: repaid (Free Nights from then on) or failed (start over). */
  readonly ending: Ending | null;
  readonly upgrades: Upgrades;
}

/** What Rosa owes at the start, and the last Night she has to repay it by. */
export const DEBT_TOTAL = 6000;
export const LAST_NIGHT = 5;

export function newSave(): Save {
  return { version: 2, night: 1, money: 0, debt: DEBT_TOTAL, ending: null, upgrades: { engine: false, armour: false } };
}

/** Saves come from browser storage, which the player can edit: never trust them. */
export function assertValidSave(save: Save): void {
  if (save.version !== 2) throw new Error(`Unsupported save version: ${String(save.version)}`);
  if (!Number.isInteger(save.night) || save.night < 1) {
    throw new Error(`Invalid save: night must be an integer >= 1, got ${String(save.night)}`);
  }
  if (!Number.isFinite(save.money) || save.money < 0) throw new Error('Invalid save: money must be a finite, non-negative number');
  if (!Number.isFinite(save.debt) || save.debt < 0 || save.debt > DEBT_TOTAL) throw new Error('Invalid save: debt out of range');
  if (save.ending !== null && save.ending !== 'repaid' && save.ending !== 'failed') throw new Error('Invalid save: unknown ending');
  // Paid off exactly when the success ending is reached: no limbo of $0 owed with the story still open.
  if ((save.debt === 0) !== (save.ending === 'repaid')) throw new Error('Invalid save: debt and ending disagree');
  if (typeof save.upgrades?.engine !== 'boolean' || typeof save.upgrades?.armour !== 'boolean') {
    throw new Error('Invalid save: upgrades must be two flags');
  }
}

/**
 * Read a save from stored JSON (or anything else). Version 1 saves (money and Night only) are
 * upgraded. Returns null for anything that is not a valid save, so a corrupt store means a new game.
 */
export function parseSave(raw: unknown): Save | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const data = raw as Record<string, unknown>;
  const candidate =
    data.version === 1
      ? { ...newSave(), night: typeof data.night === 'number' ? Math.min(data.night, LAST_NIGHT) : data.night, money: data.money }
      : {
          version: data.version,
          night: data.night,
          money: data.money,
          debt: data.debt,
          ending: data.ending,
          upgrades: data.upgrades,
        };
  try {
    assertValidSave(candidate as Save);
  } catch {
    return null;
  }
  const valid = candidate as Save;
  return { ...valid, upgrades: { engine: valid.upgrades.engine, armour: valid.upgrades.armour } };
}

/** Free Nights: the endless mode after The Debt is repaid. */
export function isFreeNight(save: Save): boolean {
  return save.ending === 'repaid';
}

/** Nights left to repay The Debt, counting the one about to be played (0 once it is settled either way). */
export function nightsLeft(save: Save): number {
  return save.ending === null ? Math.max(0, LAST_NIGHT - save.night + 1) : 0;
}

/**
 * Pay toward The Debt between Nights: up to `amount`, never more than she has or owes. Clearing it
 * is the success ending, which unlocks Free Nights.
 */
export function repay(save: Save, amount: number): Save {
  if (save.ending !== null) return save;
  const paid = Math.max(0, Math.min(amount, save.money, save.debt));
  const debt = save.debt - paid;
  return { ...save, money: save.money - paid, debt, ending: debt === 0 ? 'repaid' : null };
}

/**
 * Settle the deadline after the payments made at a dawn: if Night 5 is over and money is still
 * owed, that is the failure ending. Call with the save `endNight` returned (its `night` is the next one).
 */
export function settle(save: Save): Save {
  if (save.ending !== null || save.debt === 0) return save;
  return save.night > LAST_NIGHT ? { ...save, ending: 'failed' } : save;
}

export type UpgradeKind = keyof Upgrades;
export const UPGRADE_PRICES: Readonly<Record<UpgradeKind, number>> = { engine: 1500, armour: 1000 };

/** Buy an upgrade for her own car, if she can afford it and does not have it yet. */
export function buyUpgrade(save: Save, kind: UpgradeKind): Save {
  const price = UPGRADE_PRICES[kind];
  if (save.upgrades[kind] || save.money < price) return save;
  return { ...save, money: save.money - price, upgrades: { ...save.upgrades, [kind]: true } };
}
