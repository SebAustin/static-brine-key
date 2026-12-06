/**
 * Bot runs from the command line. Examples:
 *   pnpm bots                          10 five-Night campaigns, 10-minute Nights
 *   pnpm bots --campaigns 200          a long batch (run several with --first to use more cores)
 *   pnpm bots --seed 42 --night 3      replay one Night exactly, as printed by a failure
 * Options: --campaigns N, --first S (first campaign seed), --night-seconds T, --seed S --night N.
 */
import { performance } from 'node:perf_hooks';
import { initSimulation, newSave } from '../src/sim';
import { playCampaign, playNight, summarise, type NightRun, type Violation } from '../src/bots/run';

function option(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const value = i >= 0 ? Number(process.argv[i + 1]) : fallback;
  if (!Number.isFinite(value)) throw new Error(`--${name} needs a number`);
  return value;
}

await initSimulation();
const nightSeconds = option('night-seconds', 600);
const started = performance.now();
const runs: NightRun[] = [];
const violations: Violation[] = [];

if (process.argv.includes('--night')) {
  // Replay one Night: same seed, same save, same bot, so the same ticks.
  const run = playNight(option('seed', 1), { ...newSave(), night: option('night', 1) }, { nightSeconds });
  runs.push(run);
  violations.push(...run.violations);
} else {
  const first = option('first', 1);
  const campaigns = option('campaigns', 10);
  for (let c = first; c < first + campaigns; c++) {
    const campaign = playCampaign(c, { nightSeconds });
    runs.push(...campaign.runs);
    violations.push(...campaign.violations);
    process.stdout.write(`campaign ${c}: ${campaign.runs.length} Nights, ending ${campaign.save.ending ?? 'none'}${campaign.violations.length ? `, ${campaign.violations.length} broken` : ''}\n`);
  }
}

console.log(`\n${summarise(runs, violations, (performance.now() - started) / 1000)}`);
violations.forEach((v) => {
  console.log(`  ✗ ${v.rule} at tick ${v.tick} (seed ${v.seed}, Night ${v.night}): ${v.detail}`);
  const replay = v.campaign === null ? `--seed ${v.seed} --night ${v.night}` : `--first ${v.campaign} --campaigns 1`;
  console.log(`    replay: pnpm bots ${replay} --night-seconds ${nightSeconds}`);
});
process.exitCode = violations.length > 0 ? 1 : 0;
