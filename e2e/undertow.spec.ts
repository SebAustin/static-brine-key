import { expect, test } from '@playwright/test';

// Each test starts a Night in software WebGL.
test.describe.configure({ timeout: 90_000 });

/** A sandbox Night (`?seed=`): straight in, no intro or primer, nothing saved. */
async function startNight(page: import('@playwright/test').Page, query: string): Promise<void> {
  await page.goto(`/?seed=7&${query}`);
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 10, undefined, { timeout: 30_000 });
}

test('Dex Marlow breaks in with a subtitled segment at a milestone', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await startNight(page, 'ai=off');
  // Her first key press starts the radio (browsers need a gesture for audio).
  await page.keyboard.press('KeyW');
  await page.evaluate(() => window.__static?.cue('chase-escaped'));
  const panel = page.locator('#undertow');
  await expect(panel).toBeVisible({ timeout: 10_000 });
  // Rosa reacts first, then Dex has his say.
  await expect(panel.locator('[data-undertow="speaker"]')).toHaveText('Dex Marlow', { timeout: 30_000 });
  await expect(panel.locator('[data-undertow="text"]')).not.toHaveText('');
  await expect(panel.locator('[data-undertow="live"]')).toHaveText('Pre-written');
  // Screen readers hear every line through a live region that is always in the page.
  await expect(page.locator('[data-undertow="announce"]')).toContainText('Dex Marlow:');
  expect(errors).toEqual([]);
});

test('with Broadcasts off, nothing airs and nothing is requested', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => request.url().includes('/api/') && calls.push(request.url()));
  await startNight(page, 'broadcasts=off');
  await page.evaluate(() => window.__static?.cue('job-completed'));
  // Give a segment time it would need to appear.
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-undertow="line"]')).toBeHidden();
  expect(calls).toEqual([]);
});

test('the title remembers Broadcasts and Music switches', async ({ page }) => {
  await page.goto('/');
  const broadcasts = page.locator('[data-title="broadcasts"]');
  await expect(broadcasts).toHaveAttribute('aria-pressed', 'true');
  await broadcasts.click();
  await expect(broadcasts).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(page.locator('[data-title="broadcasts"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-title="music"]')).toHaveAttribute('aria-pressed', 'true');
});
