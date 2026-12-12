/**
 * The screenshot suite for the README and the submission: the same pictures every time.
 *
 *   pnpm build && pnpm preview     # in one terminal
 *   pnpm screenshots               # in another (or: pnpm screenshots --url https://static-brine-key.vercel.app)
 *
 * Every shot fixes the seed, the place, the hour (`?grade=`) and the Weather (`?weather=`), so a
 * change in the pictures is a change in the game. Live Broadcasts and sound are off.
 *
 * Shots 12 onward are for checking, not for show: each is a view that has caught a real bug (Job
 * beams dulled to grey, street lamps standing in a road). Look at every picture that changed
 * before shipping a ticket that touches what the player sees.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';

const args = process.argv.slice(2);
const urlFlag = args.indexOf('--url');
const BASE = urlFlag >= 0 ? args[urlFlag + 1]! : 'http://localhost:4173';
const OUT = 'docs/screenshots';
const QUIET = 'seed=7&ai=off&music=off&broadcasts=off&ambience=off';

interface Shot {
  readonly name: string;
  /** Query string after the quiet switches; null opens the title screen. */
  readonly query: string | null;
  /** Seconds of play before the picture. */
  readonly settle?: number;
  /** Graphics quality for this shot; High unless stated. */
  readonly quality?: 'low' | 'medium' | 'high';
  /** Anything to do first: open a screen, skip to dawn. */
  readonly before?: (page: Page) => Promise<void>;
}

const SHOTS: readonly Shot[] = [
  { name: '01-title', query: null },
  { name: '02-pelican-pier-dusk', query: 'spawn=20,500,0&grade=0.02&weather=clear' },
  { name: '03-marina-night', query: 'spawn=-471.75,-50,0&grade=0.5&weather=clear' },
  { name: '04-squall', query: 'spawn=-471.75,-50,0&grade=0.5&weather=squall' },
  { name: '05-haze-motel-strip', query: 'spawn=-200,4.5,90&grade=0.5&weather=haze' },
  { name: '06-refinery-from-the-causeway', query: 'spawn=500,-300,180&grade=0.5&weather=clear' },
  { name: '07-shrimp-docks-dusk', query: 'spawn=-570,90,270&grade=0.02&weather=clear' },
  { name: '08-five-star-search', query: 'spawn=-200,4.5,90&grade=0.5&weather=clear&heat=100', settle: 16 },
  { name: '09-causeway-dawn', query: 'spawn=400,-92,90&grade=1&weather=clear' },
  { name: '12-job-beam-night', query: 'spawn=-75,-233.4,90&grade=0.5&weather=clear' },
  { name: '13-job-beam-haze', query: 'spawn=-110,-233.4,90&grade=0.5&weather=haze' },
  { name: '14-respray-shop', query: 'spawn=-100,-205,0&grade=0.5&weather=clear' },
  { name: '15-bridge-lamps', query: 'spawn=320,-300,90&grade=0.5&weather=clear' },
  { name: '16-low-quality', query: 'spawn=-200,4.5,90&grade=0.5&weather=clear', quality: 'low' },
  {
    name: '17-on-foot-night',
    query: 'spawn=-100,60,0&grade=0.5&weather=clear',
    before: async (page) => {
      // Out of the car and a few steps up the street: Rosa, her shadow, the lamps and the side streets.
      await page.keyboard.press('KeyE');
      await page.waitForTimeout(1000);
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(1500);
      await page.keyboard.up('KeyW');
    },
  },
  {
    name: '10-dawn-news',
    query: 'spawn=-200,4.5,90&weather=squall',
    before: async (page) => {
      await page.evaluate('window.__static.dawn()');
      await page.waitForSelector('#news:not([hidden])', { timeout: 20_000 });
      // Bring in the first few lines of the bulletin.
      for (let i = 0; i < 3; i++) {
        await page.locator('[data-news="next"]').click();
        await page.waitForTimeout(400);
      }
    },
  },
  {
    name: '11-map',
    query: 'spawn=-200,4.5,90&grade=0.5&weather=clear',
    before: async (page) => {
      await page.keyboard.press('KeyM');
      await page.waitForTimeout(500);
    },
  },
];

mkdirSync(OUT, { recursive: true });
// Chromium on the GPU (Metal on macOS), as a player has it; software rendering would start on Low.
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
for (const shot of SHOTS) {
  // A page of its own per shot, so each starts from the quality it asks for.
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  // A shader that fails to compile draws nothing and says so only here.
  page.on('console', (message) => message.type() === 'error' && console.log(`  [${shot.name}] ${message.text().slice(0, 300)}`));
  page.on('pageerror', (error) => console.log(`  [${shot.name}] ${error.message}`));
  await page.addInitScript(`localStorage.setItem('static.settings', JSON.stringify({ quality: '${shot.quality ?? 'high'}' }))`);
  await page.goto(shot.query === null ? `${BASE}/` : `${BASE}/?${shot.query}&${QUIET}`);
  if (shot.query === null) {
    await page.waitForSelector('#title', { timeout: 60_000 });
    await page.waitForTimeout(800);
  } else {
    await page.waitForFunction('(window.__static?.snapshot().tick ?? 0) > 60', null, { timeout: 120_000 });
    await page.waitForTimeout((shot.settle ?? 1.5) * 1000);
  }
  await shot.before?.(page);
  await page.screenshot({ path: `${OUT}/${shot.name}.jpg`, type: 'jpeg', quality: 86 });
  console.log(`${shot.name}.jpg`);
  await page.close();
}
await browser.close();
