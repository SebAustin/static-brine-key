import { expect, test } from '@playwright/test';

const QUIET = 'seed=7&ai=off&music=off&broadcasts=off';

test('the ambient sound follows where Rosa is, and is muffled at the wheel', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  // The Motel Strip, at the wheel: the town's traffic, heard through the car.
  await page.goto(`/?spawn=-200,4.5,90&${QUIET}`);
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 30);
  // A key press is the gesture that lets the browser start audio.
  await page.keyboard.press('ArrowUp');
  const strip = await page.evaluate(() => window.__static!.ambience());
  expect(strip?.muffle).toBe(1);
  expect(strip?.traffic).toBeGreaterThan(0.5);

  // The Backroads: insects, and hardly any traffic.
  await page.goto(`/?spawn=418,100,0&${QUIET}`);
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 30);
  const backroads = await page.evaluate(() => window.__static!.ambience());
  expect(backroads?.insects).toBeGreaterThan(strip!.insects);
  expect(backroads?.traffic).toBeLessThan(strip!.traffic / 3);
  expect(errors).toEqual([]);
});

test('ambient sound has its own volume slider and can be switched off from the URL', async ({ page }) => {
  await page.goto(`/?spawn=-200,4.5,90&${QUIET}&ambience=off`);
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 30);
  expect(await page.evaluate(() => window.__static!.ambience())).toBeNull();

  await page.keyboard.press('Escape');
  await page.locator('[data-pause="settings"]').click();
  const slider = page.locator('#volume-ambience');
  await expect(slider).toBeVisible();
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('output[for="volume-ambience"]')).toHaveText('65%');
});

test('a chosen Weather is the Night\'s Weather: a squall rains, wets the sound and reaches the Dawn News', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`/?spawn=-200,4.5,90&${QUIET}&weather=squall`);
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 30);
  const squall = await page.evaluate(() => ({ weather: window.__static!.snapshot().weather.kind, rain: window.__static!.snapshot().rain, heard: window.__static!.ambience()?.rain }));
  expect(squall).toEqual({ weather: 'squall', rain: 1, heard: 1 });

  await page.evaluate(() => window.__static?.dawn());
  await expect(page.locator('#news')).toBeVisible({ timeout: 15_000 });
  // Next brings in each line of the pre-written news; the weather is one of them.
  const lines = page.locator('[data-news="lines"]');
  await expect(lines.locator('li').first()).toContainText('Good morning, Brine Key');
  await expect(async () => {
    if (!(await lines.textContent())?.includes('squall')) await page.locator('[data-news="next"]').click({ timeout: 1000 });
    await expect(lines).toContainText('squall', { timeout: 300 });
  }).toPass({ timeout: 30_000, intervals: [200] });

  await page.goto(`/?spawn=-200,4.5,90&${QUIET}&weather=clear`);
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 30);
  expect(await page.evaluate(() => window.__static!.snapshot().rain)).toBe(0);
  expect(errors).toEqual([]);
});
