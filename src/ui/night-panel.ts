import { UPGRADE_PRICES, type NightSummary, type Save, type UpgradeKind } from '../sim';
import { moneyLabel } from './heat-meter';

/** The Debt line on the HUD: what is owed and how many Nights are left, or Free Night. */
export function debtLabel(debt: number, nightsLeft: number, freeNight: boolean): string {
  if (freeNight) return 'Free Night · The Debt is paid';
  const nights = nightsLeft === 1 ? 'last Night' : `${nightsLeft} Nights left`;
  return `${moneyLabel(debt)} owed · ${nights}`;
}

/** The rows of the dawn summary. */
export function summaryRows(summary: NightSummary): readonly { readonly label: string; readonly value: string }[] {
  const earned = summary.moneyEarned >= 0 ? moneyLabel(summary.moneyEarned) : `−${moneyLabel(-summary.moneyEarned)}`;
  return [
    { label: 'Money earned', value: earned },
    { label: 'Jobs done', value: summary.jobsFailed > 0 ? `${summary.jobsCompleted} (${summary.jobsFailed} failed)` : `${summary.jobsCompleted}` },
    { label: 'Peak Heat', value: `${Math.min(5, Math.ceil(summary.peakHeat / 20))} of 5` },
    { label: 'Arrests', value: `${summary.arrests}` },
  ];
}

/** What a repayment button would pay right now (0 when she has nothing to pay or owes nothing). */
export function repayable(save: Save): number {
  return save.ending === null ? Math.max(0, Math.min(save.money, save.debt)) : 0;
}

export const UPGRADE_NAMES: Readonly<Record<UpgradeKind, string>> = {
  engine: 'Tuned engine',
  armour: 'Reinforced frame',
};

/** An upgrade button's label, and whether it can be bought now. */
export function upgradeOffer(save: Save, kind: UpgradeKind): { readonly label: string; readonly enabled: boolean } {
  const price = UPGRADE_PRICES[kind];
  if (save.upgrades[kind]) return { label: `${UPGRADE_NAMES[kind]} · fitted`, enabled: false };
  return { label: `${UPGRADE_NAMES[kind]} · ${moneyLabel(price)}`, enabled: save.money >= price };
}
