import { describe, expect, it } from 'vitest';
import { advanceClock, MAX_TICKS_PER_FRAME } from '../../src/app/fixed-step';
import { TICK_SECONDS } from '../../src/sim';

describe('fixed-step clock', () => {
  it('runs no tick until a full step has accumulated, and reports the leftover as alpha', () => {
    const step = advanceClock(0, TICK_SECONDS / 2);
    expect(step.ticks).toBe(0);
    expect(step.alpha).toBeCloseTo(0.5, 6);
  });

  it('runs one tick per full step and carries the remainder', () => {
    const step = advanceClock(0, TICK_SECONDS * 2.25);
    expect(step.ticks).toBe(2);
    expect(step.accumulator).toBeCloseTo(TICK_SECONDS * 0.25, 9);
  });

  it('caps catch-up ticks after a long stall instead of spiralling', () => {
    const step = advanceClock(0, 5);
    expect(step.ticks).toBe(MAX_TICKS_PER_FRAME);
    expect(step.accumulator).toBeLessThan(TICK_SECONDS);
  });

  it('ignores negative or non-finite frame times', () => {
    expect(advanceClock(0, -1).ticks).toBe(0);
    expect(advanceClock(0, Number.NaN).ticks).toBe(0);
  });
});
