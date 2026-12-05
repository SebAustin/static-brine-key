import type { JobObjective, JobResult, JobView } from '../sim';
import { moneyLabel } from './heat-meter';

/** How long the result of a Job stays on screen, in ticks. */
export const RESULT_TICKS = 6 * 60;

const OBJECTIVES: Record<JobObjective['kind'], string> = {
  'collect-crew': 'Pick up the crew',
  'need-car': 'The crew need a car with seats: bring one',
  'crew-boarding': 'The crew are getting in…',
  'return-to-crew': 'Get back to the crew’s car',
  'lose-heat': 'Lose the Heat, then make the drop-off',
  'reach-drop-off': 'Reach the drop-off',
};

export interface JobPanel {
  readonly title: string;
  readonly objective: string;
  /** 0..1 while the crew board, otherwise null. */
  readonly progress: number | null;
}

/** The objective line for the active Job, or null when she has none. */
export function jobPanel(job: JobView | null): JobPanel | null {
  if (!job) return null;
  const { objective } = job;
  return {
    title: `Getaway · ${moneyLabel(job.payout)}`,
    objective: OBJECTIVES[objective.kind],
    progress: objective.kind === 'crew-boarding' ? objective.progress : null,
  };
}

/** A short line for a Job that just ended, shown for a few seconds; null otherwise. */
export function jobResultLine(result: JobResult | null, tick: number): string | null {
  if (!result || tick - result.tick > RESULT_TICKS) return null;
  if (result.outcome === 'completed') {
    const bonus = result.bonus > 0 ? ` + ${moneyLabel(result.bonus)} clean-work bonus` : '';
    return `Getaway done · ${moneyLabel(result.payout)}${bonus}`;
  }
  if (result.reason === 'arrested') return 'Getaway failed · you were arrested';
  if (result.reason === 'dawn') return 'Getaway failed · dawn came first';
  return 'Getaway failed · the crew’s car was wrecked';
}
