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
