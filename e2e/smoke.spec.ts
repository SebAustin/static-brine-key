import { expect, test } from '@playwright/test';

interface ProbeView {
  tick: number;
  x: number;
  z: number;
  speed: number;
}

async function readProbe(page: import('@playwright/test').Page): Promise<ProbeView> {
  return page.evaluate(() => {
    const snap = window.__static?.snapshot();
    if (!snap) throw new Error('Game hook not ready');
    return { tick: snap.tick, x: snap.protagonist.position.x, z: snap.protagonist.position.z, speed: snap.vehicle?.speed ?? 0 };
  });
}

test('the game loads, renders a Night and responds to driving input', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?seed=1');

  await expect(page.locator('#game')).toBeVisible();
  // toBeVisible() ignores overlap: make sure nothing (e.g. an error overlay) covers the game.
  const topmost = await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.id);
  expect(topmost).toBe('game');
  await expect(page.locator('[data-hud="night"]')).toHaveText('Night 1');
  await expect(page.locator('[data-hud="clock"]')).toHaveText(/^\d{2}:\d{2}$/);
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 30);
  await expect(page.locator('#minimap')).toBeVisible();
  await expect(page.locator('[data-hud="district"]')).toHaveText(/^(Marina|Motel Strip|Causeway|Backroads)$/);

  const before = await readProbe(page);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window.__static?.snapshot().vehicle?.speed ?? 0) > 5);
  await page.keyboard.up('KeyW');
  const after = await readProbe(page);

  expect(after.tick).toBeGreaterThan(before.tick);
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0.5);
  await page.screenshot({ path: 'test-results/driving.png' });
  expect(errors).toEqual([]);
});

test('the full map opens with M and closes with Escape', async ({ page }) => {
  await page.goto('/?seed=1');
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 10);
  const map = page.locator('#full-map');
  await expect(map).toBeHidden();
  await page.keyboard.press('KeyM');
  await expect(map).toBeVisible();
  await page.screenshot({ path: 'test-results/full-map.png' });
  await page.keyboard.press('Escape');
  await expect(map).toBeHidden();
});

/** One spawn point per District (from the island's spawn list), facing down a street. */
const DISTRICT_VIEWS = [
  { name: 'Marina', spawn: '-471.75,-50,0', grade: 0.5 },
  { name: 'Motel Strip', spawn: '-200,4.5,90', grade: 0.02 },
  { name: 'Causeway', spawn: '330,-92,-90', grade: 0.12 },
  { name: 'Backroads', spawn: '418,100,0', grade: 0.95 },
] as const;

for (const view of DISTRICT_VIEWS) {
  test(`the ${view.name} has its own look`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // `grade` holds the colour grade at a moment of the Night, so each District is seen in a different light.
    await page.goto(`/?spawn=${view.spawn}&grade=${view.grade}&ai=off&music=off&broadcasts=off`);
    await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 30);
    await expect(page.locator('[data-hud="district"]')).toHaveText(view.name);
    await page.screenshot({ path: `test-results/district-${view.name.toLowerCase().replace(' ', '-')}.png` });
    expect(errors).toEqual([]);
  });
}

test('she can get out on foot and back into her car', async ({ page }) => {
  await page.goto('/?seed=1');
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 60);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__static?.snapshot().protagonist.mode === 'on-foot');
  await expect(page.locator('[data-hud="prompt"]')).toHaveText('E · Get in');
  await page.screenshot({ path: 'test-results/on-foot.png' });
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__static?.snapshot().protagonist.mode === 'driving');
  await expect(page.locator('[data-hud="prompt"]')).toBeHidden();
});
