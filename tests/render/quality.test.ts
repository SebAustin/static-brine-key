import { describe, expect, it } from 'vitest';
import { pixelRatioFor, QUALITY_PRESETS } from '../../src/render/quality';

describe('graphics quality', () => {
  it('costs less at each step down: fewer pixels, a shorter view, fewer props', () => {
    const { low, medium, high } = QUALITY_PRESETS;
    expect(low.maxPixelRatio).toBeLessThan(medium.maxPixelRatio);
    expect(medium.maxPixelRatio).toBeLessThan(high.maxPixelRatio);
    expect(low.drawDistance).toBeLessThan(medium.drawDistance);
    expect(medium.drawDistance).toBeLessThan(high.drawDistance);
    expect(low.props).toBe(false);
    expect(low.antialias).toBe(false);
    expect(high.props && high.antialias).toBe(true);
    // Low renders well under two thirds of the pixels medium does, on any screen.
    expect((pixelRatioFor('low', 2) / pixelRatioFor('medium', 2)) ** 2).toBeLessThan(0.4);
    expect((pixelRatioFor('low', 1) / pixelRatioFor('medium', 1)) ** 2).toBeLessThan(0.6);
  });

  it('never renders above the screen\'s own pixel ratio', () => {
    expect(pixelRatioFor('high', 1)).toBe(1);
    expect(pixelRatioFor('high', 3)).toBe(2);
    expect(pixelRatioFor('medium', Number.NaN)).toBe(1);
    expect(pixelRatioFor('low', 0)).toBe(0.75);
  });
});
