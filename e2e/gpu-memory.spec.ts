import { expect, test, type Page } from '@playwright/test';

/**
 * GPU resources must not pile up while a Night runs. Traffic, police and pedestrians come and go
 * around Rosa; each one that leaves must hand its resources back.
 *
 * The counts do rise for a while, legitimately: geometry is cached per vehicle design and per look,
 * and the wardrobe (WARDROBE looks) fills as new people walk into view. Those caches are bounded,
 * so the counts level off below the ceilings here. A leak (a model rebuilt every frame, a material
 * never disposed) grows with every frame instead, and passes the ceiling within seconds.
 */
// Programs: about 39 with the frame's finishing passes on (post.ts: bloom, the grade and, on High,
// ambient occlusion each bring a fixed few; rain and lamp halos one each). Textures: about 22, most
// of them those passes' render targets. Generated people (generated-people.ts) add one texture per
// model and one small bone texture per person on screen, handed back as they leave: about 44 in a
// crowd, and no more than 22 + 12 models + 25 people. All are bounded: a leak grows without limit.
const CEILING = { geometries: 400, textures: 64, programs: 48 } as const;

/**
 * 15 s of play at 60 ticks a second: a per-frame leak passes the ceiling several times over by
 * then (the old per-frame driver rebuild reached 2819 geometries in twice this). CI's software GPU
 * runs the game slower than real time, so the wait allows far more than 15 s.
 */
const TICKS = 900;

const sample = (page: Page) =>
  page.evaluate(() => {
    const { geometries, textures, programs } = window.__static!.stats();
    return { geometries, textures, programs };
  });

test('GPU memory stays bounded through a chase in the busiest District', async ({ page }) => {
  test.setTimeout(240_000);
  // Motel Strip at peak Heat: the densest traffic and crowds, police converging on Rosa.
  await page.goto('/?spawn=-200,4.5,90&heat=100&seed=7&ai=off&music=off&broadcasts=off');
  await page.waitForFunction((target) => (window.__static?.snapshot().tick ?? 0) >= target, TICKS, { timeout: 200_000, polling: 1000 });

  const held = await sample(page);
  test.info().annotations.push({ type: 'gpu-memory', description: JSON.stringify(held) });
  for (const key of ['geometries', 'textures', 'programs'] as const) {
    expect.soft(held[key], `${key} after ${TICKS} ticks`).toBeLessThanOrEqual(CEILING[key]);
  }
});
