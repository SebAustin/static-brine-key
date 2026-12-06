import {
  brineKey,
  createSimulation,
  drivableRoads,
  newSave,
  nightLayout,
  parseSave,
  repay,
  roadGraphFor,
  settle,
  TICK_RATE,
  unlocksFor,
  type Incident,
  type JobKind,
  type Save,
  type Snapshot,
} from '../sim';
import { createBot } from './bot';

/**
 * Bot runs: scripted players play seeded Nights headlessly through the simulation facade, and every
 * tick is checked against invariants the game must never break. A failure carries the seed, Night
 * and tick, so `pnpm bots --seed S --night N` replays it exactly (the simulation is deterministic).
 */
export interface Violation {
  /** The campaign it happened in (replay with `pnpm bots --first C --campaigns 1`), or null for a single Night. */
  readonly campaign: number | null;
  readonly seed: number;
  readonly night: number;
  readonly tick: number;
  readonly rule: string;
  readonly detail: string;
}

export interface NightStats {
  readonly seed: number;
  readonly night: number;
  readonly ticks: number;
  readonly jobsStarted: number;
  readonly jobsCompleted: Readonly<Record<JobKind, number>>;
  readonly jobsFailed: number;
  readonly failReasons: Readonly<Record<string, number>>;
  readonly arrests: number;
  readonly moneyEarned: number;
  readonly averageHeat: number;
  readonly peakHeat: number;
  readonly reports: number;
}

export interface NightRun {
  readonly stats: NightStats;
  readonly violations: readonly Violation[];
  readonly save: Save;
}

export interface RunOptions {
  /** Game seconds per Night (shortened Nights; the real game uses 25 minutes). */
  readonly nightSeconds: number;
  /** Called after every tick with the Night's number: for diagnosing a replayed failure. */
  readonly trace?: (night: number, snapshot: Snapshot, input: ReturnType<ReturnType<typeof createBot>['input']>) => void;
}

/** How long Heat may stay up once she is out of sight with no fresh crime or alarm: 20 s delay + 25 s cooling + slack. */
const HEAT_COOL_LIMIT = 50 * TICK_RATE;
/** Not moving at all for this long (with every chance to bail out) is a softlock. */
const SOFTLOCK_TICKS = 240 * TICK_RATE;
const SOFTLOCK_DISTANCE = 3;
/** Margin past the island's edge before a position counts as out of the world. */
const BOUNDS_SLACK = 5;

/** Every position the snapshot holds, with a name for reports. */
function positions(s: Snapshot): { name: string; x: number; y: number; z: number }[] {
  return [
    { name: 'Rosa', ...s.protagonist.position },
    ...s.vehicles.map((v) => ({ name: `vehicle ${v.id}`, ...v.position })),
    ...s.pedestrians.map((p) => ({ name: `person ${p.id}`, ...p.position })),
  ];
}

/** Play one Night with a bot and check it throughout. */
export function playNight(seed: number, save: Save, options: RunOptions): NightRun {
  const layout = nightLayout(brineKey(), unlocksFor(save.night));
  const graph = roadGraphFor(drivableRoads(layout));
  const sim = createSimulation({ seed, save, layout, nightSeconds: options.nightSeconds });
  const bot = createBot({ layout, graph, seed });
  const violations: Violation[] = [];
  const fail = (tick: number, rule: string, detail: string) => violations.push({ campaign: null, seed, night: save.night, tick, rule, detail });

  const incidents: Incident[] = [];
  let heatSum = 0;
  let peakHeat = 0;
  let lastAlert = 0;
  let anchor = { x: 0, z: 0, tick: 0 };
  const limit = Math.ceil(options.nightSeconds * TICK_RATE) + TICK_RATE;
  const { halfX, halfZ } = layout.bounds;

  let s = sim.snapshot();
  anchor = { x: s.protagonist.position.x, z: s.protagonist.position.z, tick: 0 };
  for (let i = 0; i < limit && !s.dawn; i++) {
    const input = bot.input(s);
    sim.tick(input);
    s = sim.snapshot();
    options.trace?.(save.night, s, input);
    incidents.push(...sim.drainIncidents());

    if (s.money < 0) fail(s.tick, 'money', `money went negative: ${s.money}`);
    positions(s).forEach((p) => {
      if (![p.x, p.y, p.z].every(Number.isFinite)) fail(s.tick, 'bounds', `${p.name} has a non-finite position`);
      else if (Math.abs(p.x) > halfX + BOUNDS_SLACK || Math.abs(p.z) > halfZ + BOUNDS_SLACK || p.y < -10) {
        fail(s.tick, 'bounds', `${p.name} left the world at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`);
      }
    });

    // Heat must cool once nothing new has happened (no sighting, crime or alarm) for long enough.
    const heat = s.heat.value;
    lastAlert = Math.max(lastAlert, s.heatAlertTick);
    if (heat > 0 && s.tick - lastAlert > HEAT_COOL_LIMIT) {
      fail(s.tick, 'heat', `Heat ${heat.toFixed(1)} still up ${((s.tick - lastAlert) / TICK_RATE).toFixed(0)} s after the last sighting or crime`);
      lastAlert = s.tick;
    }
    heatSum += heat;
    peakHeat = Math.max(peakHeat, heat);

    const p = s.protagonist.position;
    if (Math.sqrt((p.x - anchor.x) ** 2 + (p.z - anchor.z) ** 2) > SOFTLOCK_DISTANCE) anchor = { x: p.x, z: p.z, tick: s.tick };
    else if (s.tick - anchor.tick > SOFTLOCK_TICKS) {
      fail(s.tick, 'softlock', `Rosa has not moved from ${p.x.toFixed(0)},${p.z.toFixed(0)} in ${SOFTLOCK_TICKS / TICK_RATE} s (job: ${s.job?.objective.kind ?? 'none'})`);
      anchor = { x: p.x, z: p.z, tick: s.tick };
    }
  }

  if (!s.dawn) fail(s.tick, 'night-ends', 'dawn never came');
  const stats = s.stats;
  const ended = sim.endNight();
  incidents.push(...ended.incidents);
  if (parseSave(JSON.parse(JSON.stringify(ended.save))) === null) fail(s.tick, 'save', 'the save at dawn is not valid');
  if (ended.save.night !== save.night + 1) fail(s.tick, 'save', `the next Night is ${ended.save.night}, not ${save.night + 1}`);

  // Every Job that started ended, one way or the other.
  const started = incidents.filter((x) => x.kind === 'job-started').map((x) => x.jobId);
  const finished = new Set(incidents.flatMap((x) => (x.kind === 'job-completed' || x.kind === 'job-failed' ? [x.jobId] : [])));
  started.filter((id) => !finished.has(id)).forEach((id) => fail(s.tick, 'job-resolves', `Job ${id} started and never ended`));

  const completed = { getaway: 0, snatch: 0, tail: 0 };
  const failReasons: Record<string, number> = {};
  incidents.forEach((x) => {
    if (x.kind === 'job-completed') completed[x.jobKind]++;
    if (x.kind === 'job-failed') failReasons[x.reason] = (failReasons[x.reason] ?? 0) + 1;
  });
  return {
    violations,
    save: ended.save,
    stats: {
      seed,
      night: save.night,
      ticks: s.tick,
      jobsStarted: started.length,
      jobsCompleted: completed,
      jobsFailed: stats.jobsFailed + (failReasons.dawn ?? 0),
      failReasons,
      arrests: stats.arrests,
      moneyEarned: stats.moneyEarned,
      averageHeat: heatSum / Math.max(1, s.tick),
      peakHeat,
      reports: s.reports.length,
    },
  };
}

/**
 * A whole story: Nights 1 to 5 with the save carried over, repaying everything at each dawn, then
 * checking the ending is the right one for what was paid.
 */
export function playCampaign(seed: number, options: RunOptions, nights = 5): { runs: NightRun[]; violations: Violation[]; save: Save } {
  let save = newSave();
  const runs: NightRun[] = [];
  const violations: Violation[] = [];
  for (let n = 0; n < nights && save.ending !== 'failed'; n++) {
    const run = playNight(seed * 31 + save.night, save, options);
    runs.push(run);
    violations.push(...run.violations.map((v) => ({ ...v, campaign: seed })));
    save = settle(repay(run.save, run.save.money));
    const expected = save.debt === 0 ? 'repaid' : save.night > 5 ? 'failed' : null;
    if (save.ending !== expected) {
      violations.push({ campaign: seed, seed, night: run.stats.night, tick: run.stats.ticks, rule: 'ending', detail: `ending ${String(save.ending)} with ${save.debt} owed after Night ${save.night - 1}` });
    }
  }
  return { runs, violations, save };
}

/** A one-paragraph summary of a batch, for the console, README and video. */
export function summarise(runs: readonly NightRun[], violations: readonly Violation[], seconds: number): string {
  const total = (pick: (s: NightStats) => number) => runs.reduce((n, r) => n + pick(r.stats), 0);
  const completed = { getaway: total((s) => s.jobsCompleted.getaway), snatch: total((s) => s.jobsCompleted.snatch), tail: total((s) => s.jobsCompleted.tail) };
  const ticks = total((s) => s.ticks);
  const reasons: Record<string, number> = {};
  runs.forEach((r) => Object.entries(r.stats.failReasons).forEach(([k, v]) => (reasons[k] = (reasons[k] ?? 0) + v)));
  return [
    `Nights played: ${runs.length} (${(ticks / TICK_RATE / 60).toFixed(1)} game minutes, ${(ticks / Math.max(seconds, 0.001)).toFixed(0)} ticks/s)`,
    `Jobs started: ${total((s) => s.jobsStarted)} · completed: ${completed.getaway} Getaway, ${completed.snatch} Snatch, ${completed.tail} Tail · failed: ${total((s) => s.jobsFailed)} ${JSON.stringify(reasons)}`,
    `Arrests: ${total((s) => s.arrests)} · Reports filed: ${total((s) => s.reports)} · money earned: $${total((s) => s.moneyEarned)}`,
    `Heat: average ${(runs.reduce((n, r) => n + r.stats.averageHeat, 0) / Math.max(1, runs.length)).toFixed(1)}, peak ${Math.max(0, ...runs.map((r) => r.stats.peakHeat)).toFixed(0)}`,
    violations.length === 0 ? 'Invariants: all held.' : `Invariants: ${violations.length} broken.`,
  ].join('\n');
}
