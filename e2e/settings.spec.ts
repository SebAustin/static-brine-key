import { expect, test, type Page } from '@playwright/test';

const tick = (page: Page) => page.evaluate(() => window.__static?.snapshot().tick ?? 0);

test('settings open from the title and work from the keyboard alone, and they persist', async ({ page }) => {
  await page.goto('/');
  const opener = page.locator('[data-title="settings"]');
  await opener.focus();
  await page.keyboard.press('Enter');
  const settings = page.locator('#settings');
  await expect(settings).toBeVisible();

  // Focus starts on the first slider; arrows turn the music down from 70% to 60%.
  await expect(page.locator('#volume-music')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('output[for="volume-music"]')).toHaveText('60%');

  // Tab never leaves the dialog.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('#settings') !== null)).toBe(true);
  }

  // Remap "Get in / out" to F: focus its first key slot, press Enter, then F.
  const slot = page.locator('[data-bind="interact:0"]');
  await slot.focus();
  await page.keyboard.press('Enter');
  await expect(slot).toHaveText('Press a key…');
  await page.keyboard.press('KeyF');
  await expect(page.locator('[data-bind="interact:0"]')).toHaveText('F');
  await expect(page.locator('[data-settings="capture"]')).toContainText('F');
  await page.screenshot({ path: 'test-results/settings.png' });

  // Escape closes it and hands focus back to the button that opened it.
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(opener).toBeFocused();

  await page.reload();
  await page.locator('[data-title="settings"]').click();
  await expect(page.locator('output[for="volume-music"]')).toHaveText('60%');
  await expect(page.locator('[data-bind="interact:0"]')).toHaveText('F');
});

test('a remapped key drives the game, and the old one no longer does', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('static.settings', JSON.stringify({ keys: { interact: ['KeyF', null] } }));
  });
  await page.goto('/?seed=1&ai=off&music=off&broadcasts=off');
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 60);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__static!.snapshot().protagonist.mode)).toBe('driving');
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => window.__static?.snapshot().protagonist.mode === 'on-foot');
});

test('Escape pauses the Night and resumes it; a hidden tab pauses it too', async ({ page }) => {
  await page.goto('/?seed=1&ai=off&music=off&broadcasts=off');
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 30);

  await page.keyboard.press('Escape');
  await expect(page.locator('#pause')).toBeVisible();
  await expect(page.locator('[data-pause="resume"]')).toBeFocused();
  const held = await tick(page);
  await page.waitForTimeout(500);
  expect(await tick(page)).toBe(held);
  await page.screenshot({ path: 'test-results/paused.png' });

  await page.keyboard.press('Escape');
  await expect(page.locator('#pause')).toBeHidden();
  await page.waitForFunction((t) => (window.__static?.snapshot().tick ?? 0) > t + 10, held);

  // The tab goes into the background: the Night stops and the menu waits.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#pause')).toBeVisible();
  await expect(page.locator('[data-pause="reason"]')).toHaveText('Paused while you were away.');
  expect(await page.evaluate(() => window.__static!.paused())).toBe(true);
});

test('graphics quality changes what a frame costs, from the pause menu', async ({ page }) => {
  // It switches quality twice in the densest District, which takes about 25 s on a busy machine (the default limit is 30 s).
  test.setTimeout(90_000);
  // Motel Strip at dusk: dense streets, neon, the most props on the island.
  await page.goto('/?spawn=-200,4.5,90&ai=off&music=off&broadcasts=off');
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 30);
  const cost = async (quality: 'low' | 'high') => {
    await page.keyboard.press('Escape');
    await page.locator('[data-pause="settings"]').click();
    await page.locator(`#quality-${quality}`).check();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.locator('#pause')).toBeHidden();
    await page.waitForTimeout(400);
    return page.evaluate(() => window.__static!.stats());
  };
  const high = await cost('high');
  const low = await cost('low');
  expect(low.pixelRatio).toBeLessThan(high.pixelRatio);
  // The count is the last frame drawn, and a software frame at High can take longer than the wait above: ask until a Low frame has been.
  await expect.poll(async () => (await page.evaluate(() => window.__static!.stats())).calls, { timeout: 20_000 }).toBeLessThan(high.calls * 0.8);
});
