import { describe, expect, it } from 'vitest';
import { newSave } from '../../src/sim';
import { debtLabel, repayable, summaryRows, upgradeOffer } from '../../src/ui/night-panel';

describe('debt label', () => {
  it('shows what is owed and the Nights left', () => {
    expect(debtLabel(6000, 5, false)).toBe('$6,000 owed · 5 Nights left');
    expect(debtLabel(1200, 1, false)).toBe('$1,200 owed · last Night');
    expect(debtLabel(0, 0, true)).toMatch(/Free Night/);
  });
});

describe('dawn summary', () => {
  it('lists money, Jobs, peak Heat as a level, and arrests', () => {
    expect(summaryRows({ moneyEarned: 700, jobsCompleted: 2, jobsFailed: 1, peakHeat: 41, arrests: 0 })).toEqual([
      { label: 'Money earned', value: '$700' },
      { label: 'Jobs done', value: '2 (1 failed)' },
      { label: 'Peak Heat', value: '3 of 5' },
      { label: 'Arrests', value: '0' },
    ]);
    expect(summaryRows({ moneyEarned: -250, jobsCompleted: 0, jobsFailed: 0, peakHeat: 0, arrests: 1 })[0]!.value).toBe('−$250');
  });

  it('offers to repay what she can, and upgrades she can afford', () => {
    expect(repayable({ ...newSave(), money: 800 })).toBe(800);
    expect(repayable({ ...newSave(), money: 9000 })).toBe(6000);
    expect(repayable({ ...newSave(), money: 9000, ending: 'repaid', debt: 0 })).toBe(0);
    expect(upgradeOffer({ ...newSave(), money: 2000 }, 'engine')).toEqual({ label: 'Tuned engine · $1,500', enabled: true });
    expect(upgradeOffer({ ...newSave(), money: 500 }, 'armour').enabled).toBe(false);
    expect(upgradeOffer({ ...newSave(), upgrades: { engine: true, armour: false } }, 'engine').label).toMatch(/fitted/);
  });
});
