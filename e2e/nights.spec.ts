import { expect, test, type Page } from '@playwright/test';

// Each test plays at least one whole dawn (news, summary, the next Night loading) in software WebGL.
test.describe.configure({ timeout: 90_000 });

/** The Dawn News airs at every dawn: check it, then step through its lines to the summary. */
async function passTheNews(page: Page): Promise<void> {
  const news = page.locator('#news');
  // The client gives the endpoint up to 10 s before airing the pre-written lines.
  await expect(news).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-news="lines"] li').first()).toContainText('Good morning, Brine Key');
  const next = page.locator('[data-news="next"]');
  await expect(next).toBeFocused();
  // Next brings in each line; Continue (once it has settled) closes the news.
  await expect(async () => {
    await next.click({ timeout: 1000 });
    await expect(news).toBeHidden({ timeout: 300 });
  }).toPass({ timeout: 30_000, intervals: [200] });
}

test('a new game starts from the title, ends at dawn with a summary, saves and continues into Night 2', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#title')).toBeVisible();
  await expect(page.locator('[data-title="save"]')).toHaveText('No saved game.');
  await expect(page.locator('[data-title="continue"]')).toBeHidden();
  await page.locator('[data-title="new"]').click();
  await page.locator('[data-intro="skip"]').click();

  await expect(page.locator('#title')).toBeHidden();
  await expect(page.locator('[data-hud="night"]')).toHaveText('Night 1');
  await expect(page.locator('[data-hud="debt"]')).toHaveText('$6,000 owed · 5 Nights left');
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 30);
  await expect(page.locator('[data-hud="district"]')).toHaveText('Motel Strip');

  // Skip to dawn rather than wait 25 minutes.
  await page.evaluate(() => window.__static?.dawn());
  // No endpoint on the preview server: the pre-written Dawn News airs instead.
  await expect(page.locator('#news')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-news="badge"]')).toHaveText('Pre-written');
  await passTheNews(page);
  await expect(page.locator('#summary')).toBeVisible();
  await expect(page.locator('#summary dl')).toContainText('Jobs done');
  await expect(page.locator('[data-summary="repay"]')).toBeHidden(); // nothing earned, nothing to repay
  await expect(page.locator('[data-summary="engine"]')).toBeDisabled();
  await page.locator('[data-summary="next"]').click();

  // A new Night compiles its shaders again; on CI's software GPU, beside other tests, that takes a while.
  await expect(page.locator('[data-hud="night"]')).toHaveText('Night 2', { timeout: 30_000 });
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
  await passTheNews(page);
  await page.locator('[data-summary="repay"]').click();
  await expect(page.locator('[data-ending="heading"]')).toHaveText('Paid in full.');
  // The final bulletin is written for the ending.
  await expect(page.locator('[data-ending="bulletin"]')).toContainText('settled in full');
  await page.locator('[data-ending="go"]').click();
  await expect(page.locator('[data-hud="debt"]')).toContainText('Free Night');
});

test('with ?ai=off the Dawn News never calls the endpoint and airs the pre-written lines', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => request.url().includes('/api/') && calls.push(request.url()));
  await page.goto('/?ai=off');
  await page.locator('[data-title="new"]').click();
  await page.locator('[data-intro="skip"]').click();
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 10);
  await page.evaluate(() => window.__static?.dawn());
  await expect(page.locator('#news')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-news="kicker"]')).toHaveText('The morning after Night 1');
  await expect(page.locator('[data-news="badge"]')).toHaveText('Pre-written');
  await passTheNews(page);
  await expect(page.locator('#summary')).toBeVisible();
  expect(calls).toEqual([]);
});
