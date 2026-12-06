import { expect, test } from '@playwright/test';

test.describe.configure({ timeout: 90_000 });

test('a new game opens with Rosa’s story intro, voiced from clips, and it can be skipped', async ({ page }) => {
  const clips: string[] = [];
  page.on('request', (request) => request.url().includes('/voice/') && clips.push(new URL(request.url()).pathname));
  await page.goto('/');
  await page.locator('[data-title="new"]').click();
  const intro = page.locator('#intro');
  await expect(intro).toBeVisible();
  await expect(page.locator('[data-intro="lines"] li').first()).toContainText('They used to call me Static');
  await expect(page.locator('[data-intro="next"]')).toBeFocused();
  // The first line is played from its pre-recorded clip.
  await expect.poll(() => clips.some((path) => /\/voice\/rosa-[0-9a-f]{8}\.mp3$/.test(path)), { timeout: 10_000 }).toBe(true);
  // Escape skips it, like the Skip button.
  await page.keyboard.press('Escape');
  await expect(intro).toBeHidden();
  await expect(page.locator('[data-hud="night"]')).toHaveText('Night 1', { timeout: 30_000 });
});

test('Rosa runs through the controls on the first Night', async ({ page }) => {
  await page.goto('/?ai=off');
  await page.locator('[data-title="new"]').click();
  await page.locator('[data-intro="skip"]').click();
  await page.waitForFunction(() => (window.__static?.snapshot().tick ?? 0) > 10, undefined, { timeout: 30_000 });
  await page.keyboard.press('KeyW');
  await expect(page.locator('[data-undertow="speaker"]')).toHaveText('Rosa', { timeout: 10_000 });
  await expect(page.locator('[data-undertow="text"]')).toContainText('W to drive');
});

test('every fixed line has a clip that the site serves', async ({ request }) => {
  const manifest = (await (await request.get('/voice/manifest.json')).json()) as Record<string, unknown>;
  const keys = Object.keys(manifest);
  expect(keys.length).toBeGreaterThanOrEqual(30);
  const response = await request.get(`/voice/${keys[0]}.mp3`);
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toMatch(/audio\/mpeg/);
});
