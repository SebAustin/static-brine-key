import { describe, expect, it } from 'vitest';
import { createFrameWatch, TOO_SLOW_FPS } from '../../src/render/post';

/** Feed the watch `seconds` of play at `fps`. */
const play = (watch: ReturnType<typeof createFrameWatch>, fps: number, seconds: number): void => {
  for (let i = 0; i < fps * seconds; i++) watch.frame(1 / fps);
};

describe('watching the frame rate with the finishing passes on', () => {
  it('leaves them on while the game runs smoothly', () => {
    const watch = createFrameWatch();

    play(watch, 60, 20);

    expect(watch.slow).toBe(false);
  });

  it('calls a machine too slow once a stretch of play averages under the floor, and does not change its mind', () => {
    const watch = createFrameWatch();

    play(watch, TOO_SLOW_FPS - 9, 4);
    expect(watch.slow).toBe(true);

    play(watch, 60, 20);
    expect(watch.slow).toBe(true);
  });

  it('does not take a pause, a hidden tab or one long hitch for slowness', () => {
    const watch = createFrameWatch();

    play(watch, 60, 1);
    watch.frame(30);
    watch.frame(0);
    watch.frame(Number.NaN);
    watch.frame(0.4);
    play(watch, 60, 5);

    expect(watch.slow).toBe(false);
  });

  it('counts a machine that manages only a frame a second, and overlooks the first frames of a Night', () => {
    const quick = createFrameWatch();
    // Shaders compile in the first frames, even on a fast machine.
    quick.frame(3);
    quick.frame(2);
    play(quick, 60, 5);
    expect(quick.slow).toBe(false);

    const crawling = createFrameWatch();
    for (let i = 0; i < 8; i++) crawling.frame(1.2);
    expect(crawling.slow).toBe(true);
  });
});
