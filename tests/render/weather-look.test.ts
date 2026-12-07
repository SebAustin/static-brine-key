import { describe, expect, it } from 'vitest';
import { gradeAt } from '../../src/render/palette';
import { CLEAR_LOOK, weathered, weatherLook } from '../../src/render/weather-look';
import { QUALITY_PRESETS } from '../../src/render/quality';
import { ambientMix } from '../../src/audio/ambient-mix';

const squall = { kind: 'squall' as const, squall: { from: 0.4, to: 0.6 } };

describe('how the Weather looks', () => {
  it('leaves a clear Night alone', () => {
    expect(weatherLook({ kind: 'clear', squall: null }, 0, 0.5)).toEqual(CLEAR_LOOK);
    expect(weathered(gradeAt(0.5), CLEAR_LOOK)).toEqual(gradeAt(0.5));
  });

  it('thickens the air in haze without wetting anything', () => {
    expect(weatherLook({ kind: 'haze', squall: null }, 0, 0.5)).toEqual({ haze: 1, rain: 0, wet: 0 });
  });

  it('wets the roads in a squall and lets them dry afterwards', () => {
    const before = weatherLook(squall, 0, 0.3);
    const during = weatherLook(squall, 1, 0.5);
    const justAfter = weatherLook(squall, 0, 0.62);
    const later = weatherLook(squall, 0, 0.8);
    expect(before).toMatchObject({ rain: 0, wet: 0 });
    expect(before.haze).toBeGreaterThan(0);
    expect(during).toEqual({ haze: 1, rain: 1, wet: 1 });
    expect(justAfter.wet).toBeGreaterThan(0.5);
    expect(justAfter.rain).toBe(0);
    expect(later.wet).toBe(0);
  });

  it('brings the fog in and dims the sun or moon, more so in rain', () => {
    const clear = gradeAt(0.5);
    const hazy = weathered(clear, { haze: 1, rain: 0, wet: 0 });
    const raining = weathered(clear, { haze: 1, rain: 1, wet: 1 });
    expect(hazy.fogFar).toBeLessThan(clear.fogFar * 0.6);
    expect(hazy.fogNear).toBeLessThan(clear.fogNear * 0.5);
    expect(hazy.sunIntensity).toBeLessThan(clear.sunIntensity);
    expect(raining.sunIntensity).toBeLessThan(hazy.sunIntensity);
    expect(raining.sunIntensity).toBeGreaterThan(0);
    // The lamps and neon are untouched: haze makes them matter more.
    expect(hazy.glow).toBe(clear.glow);
  });

  it('draws falling rain on Medium and High only', () => {
    expect(QUALITY_PRESETS.low.rain).toBe(false);
    expect(QUALITY_PRESETS.medium.rain).toBe(true);
    expect(QUALITY_PRESETS.high.rain).toBe(true);
  });
});

describe('how the Weather sounds', () => {
  const scene = { district: 'backroads' as const, shore: 20, driving: false, speed: 0, nightProgress: 0.1 };

  it('adds rain and wind in a squall, and quietens the insects and the gulls', () => {
    const dry = ambientMix(scene);
    const wet = ambientMix({ ...scene, rain: 1 });
    expect(dry.rain).toBe(0);
    expect(wet.rain).toBe(1);
    expect(wet.wind).toBeGreaterThan(dry.wind);
    expect(wet.insects).toBeLessThan(dry.insects / 3);
    expect(wet.gulls).toBe(0);
  });
});
