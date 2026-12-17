/**
 * The same views of Rosa's car with each kind of body: code-built (`?models=code`), faceted
 * (`?models=faceted`) and realistic (the default), to judge a model against what it replaces.
 *
 *   pnpm dev                       # in one terminal
 *   pnpm tsx scripts/compare-models.ts [--url http://localhost:5173]
 *
 * Pictures land in test-results/models/: <view>-code.jpg, <view>-faceted.jpg and <view>-realistic.jpg.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';

const args = process.argv.slice(2);
const urlFlag = args.indexOf('--url');
const BASE = urlFlag >= 0 ? args[urlFlag + 1]! : 'http://localhost:5173';
const OUT = 'test-results/models';
const QUIET = 'seed=7&ai=off&music=off&broadcasts=off&ambience=off';

interface View {
  readonly name: string;
  readonly query: string;
  readonly before?: (page: Page) => Promise<void>;
}

const hold = async (page: Page, key: string, ms: number): Promise<void> => {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
};

const VIEWS: readonly View[] = [
  { name: 'behind-dusk', query: 'spawn=-200,4.5,90&grade=0.02&weather=clear' },
  { name: 'behind-night', query: 'spawn=-200,4.5,90&grade=0.5&weather=clear' },
  {
    // Out of the car and a few steps back, to see it from outside.
    name: 'on-foot-dusk',
    query: 'spawn=-100,60,0&grade=0.02&weather=clear',
    before: async (page) => {
      await page.keyboard.press('KeyE');
      await page.waitForTimeout(1000);
      await hold(page, 'KeyS', 900);
      await page.waitForTimeout(600);
    },
  },
  {
    name: 'turning-dusk',
    query: 'spawn=-200,4.5,90&grade=0.02&weather=clear',
    before: async (page) => {
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(900);
      await hold(page, 'KeyA', 700);
      await page.keyboard.up('KeyW');
    },
  },
];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
for (const view of VIEWS) {
  for (const models of ['code', 'faceted', 'realistic'] as const) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const problems: string[] = [];
    page.on('console', (message) => ['error', 'warning'].includes(message.type()) && problems.push(message.text()));
    page.on('pageerror', (error) => problems.push(error.message));
    await page.addInitScript(`localStorage.setItem('static.settings', JSON.stringify({ quality: 'high' }))`);
    await page.goto(`${BASE}/?${view.query}&${QUIET}${models === 'realistic' ? '' : `&models=${models}`}`);
    await page.waitForFunction('(window.__static?.snapshot().tick ?? 0) > 60', null, { timeout: 120_000 });
    await page.waitForTimeout(1500);
    await view.before?.(page);
    await page.screenshot({ path: `${OUT}/${view.name}-${models}.jpg`, type: 'jpeg', quality: 88 });
    console.log(`${view.name}-${models}.jpg${problems.length ? `  PROBLEMS: ${problems.join(' | ')}` : ''}`);
    await page.close();
  }
}
await browser.close();
