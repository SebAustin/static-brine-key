/**
 * Play Jobs through a real browser: the scripted bot (`src/bots`) decides what to do from each
 * snapshot, exactly as in the headless bot runs, but here its decisions are pressed as keys in the
 * page, so the whole game is in the loop: keyboard, rendering, HUD, prompts and sound.
 *
 *   pnpm build && pnpm preview        # in one terminal
 *   pnpm play:job                     # in another: Night 2, where a Snatch (a Job done partly on foot) is on offer
 *   pnpm play:job --night 3 --minutes 6
 *
 * It logs every change a player would notice (a Job taken, a stage reached, in or out of a car,
 * Heat, an arrest, a result), saves a picture at each to test-results/play-job/, and reports any
 * spell where she was on foot, walking, and getting nowhere. It exits non-zero on a page error.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createBot } from '../src/bots/bot';
import { brineKey, drivableRoads, nightLayout, roadGraphFor, unlocksFor, type PlayerInput, type Snapshot } from '../src/sim';

const args = process.argv.slice(2);
const flag = (name: string, fallback: string): string => (args.includes(name) ? args[args.indexOf(name) + 1]! : fallback);
const BASE = flag('--url', 'http://localhost:4173');
const NIGHT = Number(flag('--night', '2'));
const MINUTES = Number(flag('--minutes', '8'));
const OUT = 'test-results/play-job';

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const problems: string[] = [];
page.on('console', (message) => {
  if (message.type() === 'error') problems.push(`console error: ${message.text().slice(0, 200)}`);
});
page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));

// A saved game on the chosen Night, continued from the title screen as a player would.
await page.goto(`${BASE}/?ai=off&music=off`);
await page.evaluate(`localStorage.setItem('static.save', JSON.stringify({ version: 2, night: ${NIGHT}, money: 0, debt: 6000, ending: null, upgrades: { engine: false, armour: false } }))`);
await page.goto(`${BASE}/?ai=off&music=off`);
await page.locator('[data-title="continue"]').click();
await page.waitForFunction('(window.__static?.snapshot().tick ?? 0) > 60', null, { timeout: 120_000 });

const layout = nightLayout(brineKey(), unlocksFor(NIGHT));
const bot = createBot({ layout, graph: roadGraphFor(drivableRoads(layout)), seed: 3 });
const snapshot = async (): Promise<Snapshot> => JSON.parse((await page.evaluate('JSON.stringify(window.__static.snapshot())')) as string) as Snapshot;

/** The keys held for an input: the bot's stick is analogue, a keyboard is not. */
/** A key held for a share of every four ticks stands in for a stick pushed part of the way: feathering. */
const feather = (amount: number, tick: number): boolean => amount > 0.08 && (tick % 4) / 4 < amount;
const KEYS: readonly [string, (input: PlayerInput, tick: number) => boolean][] = [
  ['KeyW', (i, tick) => feather(i.throttle, tick)],
  ['KeyS', (i, tick) => feather(i.brake, tick)],
  ['KeyD', (i, tick) => feather(i.steer, tick)],
  ['KeyA', (i, tick) => feather(-i.steer, tick)],
  ['Space', (i) => i.handbrake],
];
const down = new Set<string>();
let shots = 0;
const note = async (what: string, s: Snapshot): Promise<void> => {
  shots += 1;
  const name = `${String(shots).padStart(2, '0')}-${what.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40)}`;
  await page.screenshot({ path: `${OUT}/${name}.png` });
  const prompt = await page.evaluate(`document.querySelector('[data-hud="prompt"]:not([hidden])')?.textContent ?? ''`);
  const objective = await page.evaluate(`[document.querySelector('[data-hud="job-title"]')?.textContent, document.querySelector('[data-hud="job-objective"]')?.textContent, document.querySelector('[data-hud="job-result"]:not([hidden])')?.textContent].filter(Boolean).join(' / ')`);
  console.log(`${(s.elapsedSeconds / 60).toFixed(1).padStart(4)} min  ${what}${objective ? `   [HUD: ${objective}]` : ''}${prompt ? `   [prompt: ${prompt}]` : ''}`);
};

let last = await snapshot();
let stuckSince: { tick: number; x: number; z: number } | null = null;
let stuckReported = false;
const key = (s: Snapshot): string => JSON.stringify({ mode: s.protagonist.mode, job: s.job ? [s.job.kind, (s.job as { stage?: string }).stage ?? ''] : null, heat: s.heat.level, arrests: s.stats.arrests, done: s.stats.jobsCompleted, failed: s.stats.jobsFailed });
await note(`Night ${NIGHT} starts: ${last.jobOffers.map((o) => o.kind).join(', ') || 'no'} Jobs on offer`, last);
const until = Date.now() + MINUTES * 60_000;
let loops = 0;
const began = Date.now();
while (Date.now() < until) {
  const s = await snapshot();
  // One decision per tick of the game: the bot counts ticks, so asking it twice about one tick confuses it.
  if (s.tick === last.tick) continue;
  loops += 1;
  if (s.dawn) break;
  const input = bot.input(s);
  for (const [code, held] of KEYS) {
    if (held(input, s.tick) && !down.has(code)) {
      await page.keyboard.down(code);
      down.add(code);
    } else if (!held(input, s.tick) && down.has(code)) {
      await page.keyboard.up(code);
      down.delete(code);
    }
  }
  if (input.interact) await page.keyboard.press('KeyE');

  if (key(s) !== key(last)) {
    const was = JSON.parse(key(last)) as Record<string, unknown>;
    const now = JSON.parse(key(s)) as Record<string, unknown>;
    const changes = Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(was[k])).map((k) => `${k}: ${JSON.stringify(was[k])} -> ${JSON.stringify(now[k])}`);
    if (s.lastJobResult && s.stats.jobsCompleted + s.stats.jobsFailed !== last.stats.jobsCompleted + last.stats.jobsFailed) changes.push(`result: ${JSON.stringify(s.lastJobResult)}`);
    await note(changes.join('; '), s);
  }
  // On foot, pushing forward, and going nowhere for two seconds: the bug a player feels at once.
  const pushing = s.protagonist.mode === 'on-foot' && input.throttle > 0.25;
  if (!pushing) {
    stuckSince = null;
    stuckReported = false;
  } else if (!stuckSince || Math.hypot(s.protagonist.position.x - stuckSince.x, s.protagonist.position.z - stuckSince.z) > 0.5) {
    stuckSince = { tick: s.tick, x: s.protagonist.position.x, z: s.protagonist.position.z };
    stuckReported = false;
  } else if (!stuckReported && s.tick - stuckSince.tick > 120) {
    stuckReported = true;
    problems.push(`on foot and stuck at ${s.protagonist.position.x.toFixed(1)}, ${s.protagonist.position.z.toFixed(1)} (${(s.elapsedSeconds / 60).toFixed(1)} min)`);
    await note('ON FOOT AND STUCK for two seconds while walking', s);
  }
  last = s;
}
for (const code of down) await page.keyboard.up(code);
const end = await snapshot();
console.log(`control loop: ${(loops / ((Date.now() - began) / 1000)).toFixed(0)} decisions a second`);
await note(`stopped: ${end.stats.jobsCompleted} Jobs done, ${end.stats.jobsFailed} failed, ${end.stats.arrests} arrests, $${end.stats.moneyEarned} earned`, end);
await browser.close();
console.log(problems.length === 0 ? '\nNo problems.' : `\n${problems.length} problem(s):\n${[...new Set(problems)].map((p) => `  - ${p}`).join('\n')}`);
process.exit(problems.some((p) => p.includes('error')) ? 1 : 0);
