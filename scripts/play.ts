/**
 * A playtest: a first visit played through a real browser with the keyboard, the way a player
 * would. It reports what a test of one feature cannot: errors and warnings in the console, and
 * whether each ordinary thing a player does (drive, brake, get out, walk, pause, change a setting,
 * reach dawn, start Night 2) leaves the game where it should.
 *
 *   pnpm build && pnpm preview     # in one terminal
 *   pnpm play                      # in another (or: pnpm play --url https://static-brine-key.vercel.app)
 *   pnpm play --engine firefox     # chromium (default), webkit or firefox
 *
 * It exits non-zero if a step fails or the page raises an error. Pictures of each step go to
 * test-results/play/. Page code is passed as strings: tsx renames functions, which breaks
 * page.evaluate(fn).
 */
import { mkdirSync } from 'node:fs';
import { chromium, firefox, webkit, type Page } from '@playwright/test';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const BASE = flag('--url') ?? 'http://localhost:4173';
const ENGINE = flag('--engine') ?? 'chromium';
const OUT = 'test-results/play';

const launch = {
  chromium: () => chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] }),
  webkit: () => webkit.launch(),
  firefox: () => firefox.launch({ firefoxUserPrefs: { 'webgl.force-enabled': true } }),
}[ENGINE];
if (!launch) throw new Error(`Unknown engine: ${ENGINE}`);

/** Console warnings every engine prints that say nothing about the game. */
const NOISE = [/WebGL context was lost/, /lazy initialization/, /Depth texture comparison/, /GPU stall due to ReadPixels/];

mkdirSync(OUT, { recursive: true });
const browser = await launch();
const page: Page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const problems: string[] = [];
page.on('console', (message) => {
  if ((message.type() === 'error' || message.type() === 'warning') && !NOISE.some((n) => n.test(message.text()))) problems.push(`${message.type()}: ${message.text().slice(0, 200)}`);
});
page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));

interface State {
  mode: string;
  x: number;
  z: number;
  speed: number | null;
  night: number;
  tick: number;
  paused: boolean;
}
const state = (): Promise<State> =>
  page.evaluate(
    `(() => { const s = window.__static.snapshot(); return { mode: s.protagonist.mode, x: s.protagonist.position.x, z: s.protagonist.position.z, speed: s.vehicle ? s.vehicle.speed : null, night: s.night, tick: s.tick, paused: window.__static.paused() }; })()`,
  ) as Promise<State>;
const hold = async (key: string, ms: number): Promise<void> => {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
};
let step = 0;
const check = async (what: string, ok: boolean, detail = ''): Promise<void> => {
  step += 1;
  await page.screenshot({ path: `${OUT}/${String(step).padStart(2, '0')}-${what.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png` });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
  if (!ok) problems.push(`step failed: ${what} ${detail}`);
};
const moved = (a: State, b: State): number => Math.hypot(b.x - a.x, b.z - a.z);

// A new game from the title screen, as a first visitor has it (no test switches but AI off).
await page.goto(`${BASE}/?ai=off`);
await page.waitForSelector('#title', { timeout: 60_000 });
await check('the title screen shows', await page.locator('[data-title="new"]').isVisible());
await page.locator('[data-title="new"]').click();
await page.locator('[data-intro="skip"]').click();
await page.waitForFunction('(window.__static?.snapshot().tick ?? 0) > 30', null, { timeout: 120_000 });
const start = await state();
await check('the Night starts with Rosa at the wheel', start.mode === 'driving' && start.night === 1);

await hold('KeyW', 4000);
const rolling = await state();
await check('the car pulls away', moved(start, rolling) > 30 && (rolling.speed ?? 0) > 10, `${moved(start, rolling).toFixed(0)} m, ${(rolling.speed ?? 0).toFixed(0)} m/s`);

await page.keyboard.down('KeyW');
await hold('KeyD', 1000);
await page.keyboard.up('KeyW');
// Brake until she is nearly stopped, then let go: holding the brake any longer is reverse.
await page.keyboard.down('KeyS');
for (let i = 0; i < 80 && ((await state()).speed ?? 0) > 1.5; i++) await page.waitForTimeout(50);
await page.keyboard.up('KeyS');
await page.waitForTimeout(1500);
const stopped = await state();
await check('it steers and brakes to a stop', Math.abs(stopped.speed ?? 99) < 3, `${(stopped.speed ?? 0).toFixed(1)} m/s`);

await page.keyboard.press('KeyE');
await page.waitForTimeout(1200);
const out = await state();
await check('a tap of E gets her out', out.mode === 'on-foot');

// Where she stops is not fixed (traffic differs by engine timing), so she may be facing a wall or
// her own car: walk ahead, and if that is blocked, turn and walk, as a player would.
await hold('KeyW', 2500);
let walked = await state();
let turns = 0;
while (moved(out, walked) < 2 && turns < 3) {
  turns += 1;
  await hold('KeyA', 700);
  await hold('KeyW', 2000);
  walked = await state();
}
await check('she walks', moved(out, walked) > 2, `${moved(out, walked).toFixed(1)} m${turns ? `, after turning ${turns} time(s)` : ''}`);

await page.keyboard.press('Escape');
await page.waitForTimeout(400);
const held = await state();
await page.waitForTimeout(800);
await check('Escape pauses the Night', held.paused && (await state()).tick === held.tick);

await page.locator('[data-pause="settings"]').click();
await page.locator('#quality-low').check();
await check('the settings open from the pause menu', await page.locator('#settings').isVisible());
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.keyboard.press('Escape');
await page.waitForTimeout(1500);
const resumed = await state();
await check('Escape backs out and the Night carries on, on Low quality', !resumed.paused && resumed.tick > held.tick);

await page.keyboard.press('KeyM');
await page.waitForTimeout(500);
await check('M opens the map', await page.locator('#full-map').isVisible());
await page.keyboard.press('KeyM');

// Dawn, the news, the summary, and into Night 2.
await page.evaluate('window.__static.dawn()');
await page.waitForSelector('#news:not([hidden])', { timeout: 20_000 });
await check('the Dawn News airs', true);
for (let i = 0; i < 14 && !(await page.locator('#news').isHidden()); i++) {
  await page.locator('[data-news="next"]').click({ timeout: 1500 }).catch(() => undefined);
  await page.waitForTimeout(350);
}
await page.waitForSelector('#summary:not([hidden])', { timeout: 10_000 });
await check('the summary follows the news', true);
await page.locator('[data-summary="next"]').click();
await page.waitForFunction('(window.__static?.snapshot().night ?? 0) === 2 && window.__static.snapshot().tick > 60', null, { timeout: 120_000 });
await page.waitForTimeout(1000);
await check('Night 2 starts', (await state()).night === 2);

await browser.close();
console.log(problems.length === 0 ? `\n${ENGINE}: played through with no problems.` : `\n${ENGINE}: ${problems.length} problem(s):\n${problems.map((p) => `  - ${p}`).join('\n')}`);
process.exit(problems.length === 0 ? 0 : 1);
