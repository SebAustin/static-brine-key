import type { JobKind, JobObjective, JobResult, JobView } from '../sim';
import { vehicleName } from './prompt';
import { moneyLabel } from './heat-meter';

/** How long the result of a Job stays on screen, in ticks. */
export const RESULT_TICKS = 6 * 60;

const JOB_NAMES: Record<JobKind, string> = { getaway: 'Getaway', snatch: 'Snatch', tail: 'Tail' };

const OBJECTIVES: Record<Exclude<JobObjective['kind'], 'take-target' | 'tail'>, string> = {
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
  /** Tail: the driver's suspicion, 0..1, shown as a warning meter; otherwise null. */
  readonly suspicion: number | null;
}

function tailLine(objective: Extract<JobObjective, { kind: 'tail' }>): string {
  if (!objective.moving) return `Find the ${objective.colour} ${vehicleName(objective.type)}: it moves off when you get close`;
  if (objective.losing > 0) return `Don’t lose the ${objective.colour} ${vehicleName(objective.type)}: close the gap`;
  if (objective.suspicion > 0.6) return 'Back off: the driver is getting suspicious';
  return `Tail the ${objective.colour} ${vehicleName(objective.type)} · not too close, don’t lose it`;
}

function objectiveLine(objective: JobObjective): string {
  if (objective.kind === 'take-target') return `Take the marked ${objective.colour} ${vehicleName(objective.type)} · unseen pays best`;
  if (objective.kind === 'tail') return tailLine(objective);
  return OBJECTIVES[objective.kind];
}

/** The objective line for the active Job, or null when she has none. */
export function jobPanel(job: JobView | null): JobPanel | null {
  if (!job) return null;
  const { objective } = job;
  return {
    title: `${JOB_NAMES[job.kind]} · ${moneyLabel(job.payout)}`,
    objective: objectiveLine(objective),
    progress: objective.kind === 'crew-boarding' ? objective.progress : null,
    suspicion: objective.kind === 'tail' ? objective.suspicion : null,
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
  if (result.reason === 'spotted') return 'Tail failed · the driver spotted you';
  if (result.reason === 'lost') return 'Tail failed · you lost them';
  if (result.kind === 'tail') return 'Tail failed · their car was wrecked';
  return result.kind === 'getaway' ? 'Getaway failed · the crew’s car was wrecked' : 'Snatch failed · the marked car was wrecked';
}
