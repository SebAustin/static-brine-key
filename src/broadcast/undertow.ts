import type { HeatView, Incident } from '../sim';
import { localBroadcast, toWire } from './client.js';
import type { BroadcastResponse } from './lines.js';
import type { BroadcastRequest, UndertowTrigger } from './request.js';

/**
 * The Undertow during a Night: when Dex Marlow breaks into the music, and with what.
 *
 * Segments come at milestones (a Job done or failed, an arrest, a chase shaken off), at most
 * `maxPerNight` a Night and never closer than `minGapSeconds`, so the commentary stays special. The
 * request goes out the moment the milestone happens; a short station sting covers the wait, and if
 * the endpoint hasn't answered by the deadline, a pre-written segment airs instead.
 */
export interface PacingRules {
  readonly maxPerNight: number;
  readonly minGapSeconds: number;
}

export const UNDERTOW_PACING: PacingRules = { maxPerNight: 6, minGapSeconds: 90 };
/** How long a segment may take to arrive before the pre-written one airs. */
export const SEGMENT_DEADLINE_MS = 6000;

export interface PacingState {
  readonly aired: number;
  readonly lastAiredTick: number | null;
  /** Whether the police were chasing her: an escape is the end of a chase without an arrest. */
  readonly chasing: boolean;
}

export const START_PACING: PacingState = { aired: 0, lastAiredTick: null, chasing: false };

/** Most to least newsworthy, when several happen in the same frame. */
const PRIORITY: readonly UndertowTrigger[] = ['arrest', 'job-failed', 'job-completed', 'chase-escaped'];

/** The milestone (if any) that these just-drained Incidents and the current Heat mark. */
export function milestone(fresh: readonly Incident[], heat: HeatView, wasChasing: boolean): { trigger: UndertowTrigger | null; chasing: boolean } {
  const arrested = fresh.some((i) => i.kind === 'arrest');
  // A Job abandoned at dawn is the Dawn News's to report, not Dex's.
  const failed = fresh.some((i) => i.kind === 'job-failed' && i.reason !== 'dawn');
  const completed = fresh.some((i) => i.kind === 'job-completed');
  const escaped = wasChasing && !arrested && heat.value === 0;
  const chasing = !arrested && !escaped && (heat.status === 'pursued' || (wasChasing && heat.value > 0));
  const happened: Readonly<Record<UndertowTrigger, boolean>> = { arrest: arrested, 'job-failed': failed, 'job-completed': completed, 'chase-escaped': escaped };
  return { trigger: PRIORITY.find((t) => happened[t]) ?? null, chasing };
}

/** Whether a milestone at `tick` may air under the rules, and the pacing after it. */
export function pace(state: PacingState, tick: number, trigger: UndertowTrigger | null, rules: PacingRules, ticksPerSecond: number): { state: PacingState; air: boolean } {
  if (trigger === null || state.aired >= rules.maxPerNight) return { state, air: false };
  if (state.lastAiredTick !== null && tick - state.lastAiredTick < rules.minGapSeconds * ticksPerSecond) return { state, air: false };
  return { state: { ...state, aired: state.aired + 1, lastAiredTick: tick }, air: true };
}

export interface UndertowOptions {
  /** Broadcasts on. Off: no segments and no requests at all, only music. */
  readonly enabled: boolean;
  readonly night: number;
  readonly ticksPerSecond: number;
  readonly rules?: PacingRules;
  readonly deadlineMs?: number;
  /** Ask the Broadcast endpoint (never rejects: it falls back by itself). */
  readonly request: (request: BroadcastRequest) => Promise<BroadcastResponse>;
  /** Money and The Debt as they stand, for the facts. */
  readonly context: () => { readonly debt: number; readonly moneyEarned: number; readonly weather?: BroadcastRequest['weather'] };
  /** Every milestone, aired or not (Rosa reacts to all of them; Dex only when paced). */
  readonly onMilestone?: (trigger: UndertowTrigger) => void;
  /** A segment is about to air: play the station sting while it is fetched. */
  readonly onBreakIn?: (trigger: UndertowTrigger) => void;
  /** Put a segment on air (subtitles, ducking the music). */
  readonly air: (segment: BroadcastResponse, trigger: UndertowTrigger) => void;
}

export interface Undertow {
  /** Feed one frame: the tick, the Heat and the Incidents just drained from the simulation. */
  observe(tick: number, heat: HeatView, fresh: readonly Incident[]): void;
  /**
   * A milestone from outside the Incident log (the browser tests' hook): paced, and silent with
   * Broadcasts off, exactly like a real one.
   */
  cue(tick: number, trigger: UndertowTrigger): void;
  /** Every Incident observed tonight, oldest first (the Dawn News needs the whole Night). */
  readonly log: readonly Incident[];
}

export function createUndertow(options: UndertowOptions): Undertow {
  const rules = options.rules ?? UNDERTOW_PACING;
  const deadlineMs = options.deadlineMs ?? SEGMENT_DEADLINE_MS;
  let log: readonly Incident[] = [];
  let pacing = START_PACING;
  let onAir = false;

  const breakIn = (trigger: UndertowTrigger): void => {
    const { debt, moneyEarned, weather = null } = options.context();
    const request: BroadcastRequest = { kind: 'undertow', trigger, night: options.night, ending: null, debt, moneyEarned, incidents: toWire(log), weather };
    onAir = true;
    options.onBreakIn?.(trigger);
    let settled = false;
    const finish = (segment: BroadcastResponse): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      onAir = false;
      options.air(segment, trigger);
    };
    // Too slow: the pre-written segment airs, and the late answer is dropped.
    const timer = setTimeout(() => void localBroadcast(request, 'offline').then(finish), deadlineMs);
    void options.request(request).then(finish, () => localBroadcast(request, 'offline').then(finish));
  };

  const consider = (tick: number, trigger: UndertowTrigger | null): void => {
    // Off air, or Dex is already mid-segment: the milestone passes without a break-in.
    if (!options.enabled || onAir) return;
    const paced = pace(pacing, tick, trigger, rules, options.ticksPerSecond);
    pacing = paced.state;
    if (paced.air && trigger) breakIn(trigger);
  };

  return {
    observe(tick, heat, fresh) {
      if (fresh.length > 0) log = [...log, ...fresh];
      const seen = milestone(fresh, heat, pacing.chasing);
      pacing = { ...pacing, chasing: seen.chasing };
      if (seen.trigger) options.onMilestone?.(seen.trigger);
      consider(tick, seen.trigger);
    },
    cue(tick, trigger) {
      consider(tick, trigger);
    },
    get log() {
      return log;
    },
  };
}
