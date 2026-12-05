import { describe, expect, it } from 'vitest';
import type { JobView } from '../../src/sim';
import { jobPanel, jobResultLine, RESULT_TICKS } from '../../src/ui/job-panel';

const job = (objective: JobView['objective']): JobView => ({
  id: 0,
  kind: 'getaway',
  stage: 'collect-crew',
  payout: 650,
  crewVehicleId: null,
  objective,
});

describe('job panel', () => {
  it('is empty with no Job', () => {
    expect(jobPanel(null)).toBeNull();
  });

  it('names the Job, its pay and the next step', () => {
    expect(jobPanel(job({ kind: 'collect-crew', at: { x: 0, z: 0 } }))).toEqual({
      title: 'Getaway · $650',
      objective: 'Pick up the crew',
      progress: null,
    });
    expect(jobPanel(job({ kind: 'lose-heat', at: { x: 0, z: 0 } }))?.objective).toMatch(/Lose the Heat/);
  });

  it('shows boarding progress', () => {
    expect(jobPanel(job({ kind: 'crew-boarding', at: { x: 0, z: 0 }, progress: 0.5 }))?.progress).toBe(0.5);
  });
});

describe('job result line', () => {
  const done = { outcome: 'completed', kind: 'getaway', tick: 100, payout: 500, bonus: 200, reason: null } as const;
  it('reports pay and bonus for a few seconds, then disappears', () => {
    expect(jobResultLine(done, 120)).toBe('Getaway done · $500 + $200 clean-work bonus');
    expect(jobResultLine(done, 100 + RESULT_TICKS + 1)).toBeNull();
    expect(jobResultLine(null, 0)).toBeNull();
  });

  it('says why a Job failed', () => {
    expect(jobResultLine({ ...done, outcome: 'failed', bonus: 0, payout: 0, reason: 'arrested' }, 100)).toMatch(/arrested/);
    expect(jobResultLine({ ...done, outcome: 'failed', bonus: 0, payout: 0, reason: 'wrecked' }, 100)).toMatch(/wrecked/);
  });
});
