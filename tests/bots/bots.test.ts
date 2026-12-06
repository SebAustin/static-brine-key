import { beforeAll, describe, expect, it } from 'vitest';
import { playCampaign, playNight, summarise } from '../../src/bots/run';
import { initSimulation, newSave } from '../../src/sim';

beforeAll(async () => {
  await initSimulation();
});

/**
 * The short bot batch that runs on every push: bots play Nights through the facade and every
 * invariant is checked each tick. Longer batches: `pnpm bots --campaigns 200`.
 */
describe('bot runs', () => {
  it(
    'play a five-Night campaign (short Nights) without breaking any invariant',
    () => {
      const campaign = playCampaign(7, { nightSeconds: 150 });
      const report = summarise(campaign.runs, campaign.violations, 1);
      expect(campaign.violations, report).toEqual([]);
      expect(campaign.runs.length).toBe(5);
      // With nothing repaid in five short Nights, the story ends unpaid.
      expect(campaign.save.ending === 'failed' || campaign.save.ending === 'repaid').toBe(true);
    },
    240_000,
  );

  it.each([3, 11])(
    'play a full-island Night on seed %i without breaking any invariant',
    (seed) => {
      const run = playNight(seed, { ...newSave(), night: 4 }, { nightSeconds: 420 });
      expect(run.violations, summarise([run], run.violations, 1)).toEqual([]);
      expect(run.stats.ticks).toBeGreaterThan(420 * 60 - 2);
    },
    240_000,
  );

  it('replay exactly: the same seed and save give the same Night', () => {
    const a = playNight(5, { ...newSave(), night: 2 }, { nightSeconds: 60 });
    const b = playNight(5, { ...newSave(), night: 2 }, { nightSeconds: 60 });
    expect(a.stats).toEqual(b.stats);
  }, 120_000);
});
