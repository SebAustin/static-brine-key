import type { JobKind, JobObjective, JobResult, JobView } from '../sim';
import { vehicleName } from './prompt';
import { moneyLabel } from './heat-meter';

/** How long the result of a Job stays on screen, in ticks. */
export const RESULT_TICKS = 6 * 60;

const JOB_NAMES: Record<JobKind, string> = { getaway: 'Getaway', snatch: 'Snatch' };

const OBJECTIVES: Record<Exclude<JobObjective['kind'], 'take-target'>, string> = {
  'collect-crew': 'Pick up the crew',
  'need-car': 'The crew need a car with seats: bring one',
  'crew-boarding': 'The crew are getting in…',
  'return-to-crew': 'Get back to the crew’s car',
  'return-to-target': 'Get back in the marked car',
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
    title: `${JOB_NAMES[job.kind]} · ${moneyLabel(job.payout)}`,
    objective:
      objective.kind === 'take-target'
        ? `Take the marked ${objective.colour} ${vehicleName(objective.type)} · unseen pays best`
        : OBJECTIVES[objective.kind],
    progress: objective.kind === 'crew-boarding' ? objective.progress : null,
  };
}

/** A short line for a Job that just ended, shown for a few seconds; null otherwise. */
export function jobResultLine(result: JobResult | null, tick: number): string | null {
  if (!result || tick - result.tick > RESULT_TICKS) return null;
  if (result.outcome === 'completed') {
    const bonus = result.bonus > 0 ? ` + ${moneyLabel(result.bonus)} clean-work bonus` : '';
    return `${JOB_NAMES[result.kind]} done · ${moneyLabel(result.payout)}${bonus}`;
  }
  const name = JOB_NAMES[result.kind];
  if (result.reason === 'arrested') return `${name} failed · you were arrested`;
  if (result.reason === 'dawn') return `${name} failed · dawn came first`;
  return result.kind === 'getaway' ? 'Getaway failed · the crew’s car was wrecked' : 'Snatch failed · the marked car was wrecked';
}
