import { describe, expect, it } from 'vitest';
import type { JobView } from '../../src/sim';
import { jobPanel, jobResultLine, RESULT_TICKS } from '../../src/ui/job-panel';

const job = (objective: JobView['objective']): JobView => ({
  id: 0,
  kind: 'getaway',
  stage: 'collect-crew',
  payout: 650,
  vehicleId: null,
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
      suspicion: null,
    });
    expect(jobPanel(job({ kind: 'lose-heat', at: { x: 0, z: 0 } }))?.objective).toMatch(/Lose the Heat/);
  });

  it('shows boarding progress', () => {
    expect(jobPanel(job({ kind: 'crew-boarding', at: { x: 0, z: 0 }, progress: 0.5 }))?.progress).toBe(0.5);
  });
});

describe('tail panel', () => {
  const tail = (suspicion: number, losing: number): JobView['objective'] => ({
    kind: 'tail', at: { x: 0, z: 0 }, type: 'van', colour: 'white', suspicion, losing, moving: true,
  });
  it('names the car, warns when suspicion is high or the car is slipping away, and shows the meter', () => {
    const view = (objective: JobView['objective']) => jobPanel({ ...job(objective), kind: 'tail', stage: 'tail' });
    expect(view(tail(0.2, 0))).toMatchObject({ title: 'Tail · $650', objective: 'Tail the white van · not too close, don’t lose it', suspicion: 0.2 });
    expect(view(tail(0.8, 0))?.objective).toMatch(/suspicious/);
    expect(view(tail(0.1, 0.3))?.objective).toMatch(/lose the white van/);
    expect(view({ ...(tail(0, 0) as object), moving: false } as JobView['objective'])?.objective).toMatch(/moves off when you get close/);
  });

  it('says why a Tail failed', () => {
    const failed = { outcome: 'failed', kind: 'tail', tick: 100, payout: 0, bonus: 0 } as const;
    expect(jobResultLine({ ...failed, reason: 'spotted' }, 100)).toMatch(/spotted/);
    expect(jobResultLine({ ...failed, reason: 'lost' }, 100)).toMatch(/lost them/);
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
