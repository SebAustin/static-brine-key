import { expect, test } from '@playwright/test';

test('a new game starts from the title, ends at dawn with a summary, saves and continues into Night 2', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#title')).toBeVisible();
  await expect(page.locator('[data-title="save"]')).toHaveText('No saved game.');
  await expect(page.locator('[data-title="continue"]')).toBeHidden();
  await page.locator('[data-title="new"]').click();

  await expect(page.locator('#title')).toBeHidden();
  await expect(page.locator('[data-hud="night"]')).toHaveText('Night 1');
  await expect(page.locator('[data-hud="debt"]')).toHaveText('$6,000 owed · 5 Nights left');
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 30);
  await expect(page.locator('[data-hud="district"]')).toHaveText('Motel Strip');

  // Skip to dawn rather than wait 25 minutes.
  await page.evaluate(() => window.__static?.dawn());
  await expect(page.locator('#summary')).toBeVisible();
  await expect(page.locator('#summary dl')).toContainText('Jobs done');
  await expect(page.locator('[data-summary="repay"]')).toBeHidden(); // nothing earned, nothing to repay
  await expect(page.locator('[data-summary="engine"]')).toBeDisabled();
  await page.locator('[data-summary="next"]').click();

  await expect(page.locator('[data-hud="night"]')).toHaveText('Night 2');
  await expect(page.locator('[data-hud="debt"]')).toHaveText('$6,000 owed · 4 Nights left');

  // A fresh visit offers to continue the saved game.
  await page.goto('/');
  await expect(page.locator('[data-title="save"]')).toContainText('Night 2');
  await page.locator('[data-title="continue"]').click();
  await expect(page.locator('[data-hud="night"]')).toHaveText('Night 2');

  // Reset takes two presses, then there is no save.
  await page.goto('/');
  await page.locator('[data-title="reset"]').click();
  await expect(page.locator('[data-title="reset"]')).toContainText('Press again');
  await page.locator('[data-title="reset"]').click();
  await expect(page.locator('[data-title="save"]')).toHaveText('No saved game.');
  expect(errors).toEqual([]);
});

test('a reload on the last dawn cannot dodge the deadline: the summary comes back, then the ending', async ({ page }) => {
  await page.goto('/');
  // As stored at the dawn after Night 5, before she chose what to repay.
  await page.evaluate(() =>
    localStorage.setItem(
      'static.save',
      JSON.stringify({ version: 2, night: 6, money: 900, debt: 6000, ending: null, upgrades: { engine: false, armour: false } }),
    ),
  );
  await page.goto('/');
  await expect(page.locator('#summary')).toBeVisible();
  await expect(page.locator('[data-summary="repay"]')).toHaveText('Repay $900');
  await page.locator('[data-summary="repay"]').click();
  await expect(page.locator('[data-summary="next"]')).toBeFocused();
  await expect(page.locator('[data-summary="next"]')).toHaveText('Face the morning');
  await page.locator('[data-summary="next"]').click();
  await expect(page.locator('#ending')).toBeVisible();
  await expect(page.locator('[data-ending="heading"]')).toHaveText('The Debt stands.');
  await page.locator('[data-ending="go"]').click();
  await expect(page.locator('[data-hud="night"]')).toHaveText('Night 1');
  await expect(page.locator('[data-hud="debt"]')).toHaveText('$6,000 owed · 5 Nights left');
});

test('repaying in full is the success ending, and Free Nights follow', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() =>
    localStorage.setItem(
      'static.save',
      JSON.stringify({ version: 2, night: 4, money: 7000, debt: 6000, ending: null, upgrades: { engine: false, armour: false } }),
    ),
  );
  await page.goto('/');
  await page.locator('[data-title="continue"]').click();
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 10);
  await page.evaluate(() => window.__static?.dawn());
  await page.locator('[data-summary="repay"]').click();
  await expect(page.locator('[data-ending="heading"]')).toHaveText('Paid in full.');
  await page.locator('[data-ending="go"]').click();
  await expect(page.locator('[data-hud="debt"]')).toContainText('Free Night');
});
