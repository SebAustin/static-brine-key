import { beforeAll, describe, expect, it } from 'vitest';
import { createSimulation, initSimulation, newSave, NEUTRAL_INPUT, rainAt, weatherFor, weatherOf, WEATHER_KINDS, type PlayerInput, type Snapshot, type WeatherKind } from '../../src/sim';

describe("a Night's Weather", () => {
  it('is fixed by the seed and the Night: the same two numbers always give the same sky', () => {
    for (let seed = 0; seed < 50; seed++) {
      for (let night = 1; night <= 5; night++) expect(weatherFor(seed, night)).toEqual(weatherFor(seed, night));
    }
    // Different Nights of one game do not all share a sky.
    const kinds = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((night) => weatherFor(7, night).kind));
    expect(kinds.size).toBeGreaterThan(1);
  });

  it('is clear most often, hazy sometimes, and brings a squall about one Night in four', () => {
    const counts: Record<WeatherKind, number> = { clear: 0, haze: 0, squall: 0 };
    for (let seed = 0; seed < 2000; seed++) counts[weatherFor(seed, 1 + (seed % 5)).kind]++;
    expect(counts.clear).toBeGreaterThan(counts.haze);
    expect(counts.haze).toBeGreaterThan(counts.squall * 0.8);
    expect(counts.squall / 2000).toBeGreaterThan(0.18);
    expect(counts.squall / 2000).toBeLessThan(0.32);
  });

  it('gives a squall a start and an end inside the Night, after dusk and before dawn', () => {
    let seen = 0;
    for (let seed = 0; seed < 400; seed++) {
      const weather = weatherFor(seed, 2);
      if (weather.kind !== 'squall') {
        expect(weather.squall).toBeNull();
        continue;
      }
      seen++;
      expect(weather.squall!.from).toBeGreaterThanOrEqual(0.2);
      expect(weather.squall!.to).toBeGreaterThan(weather.squall!.from + 0.1);
      expect(weather.squall!.to).toBeLessThan(0.9);
      // Dry before it, raining in the middle, dry after it, and never a jump.
      expect(rainAt(weather, weather.squall!.from - 0.01)).toBe(0);
      expect(rainAt(weather, (weather.squall!.from + weather.squall!.to) / 2)).toBe(1);
      expect(rainAt(weather, weather.squall!.to + 0.01)).toBe(0);
      for (let p = 0; p < 1; p += 0.002) expect(Math.abs(rainAt(weather, p + 0.002) - rainAt(weather, p))).toBeLessThan(0.1);
    }
    expect(seen).toBeGreaterThan(50);
  });

  it('never rains on a clear or hazy Night, and a chosen squall rains all Night', () => {
    [0, 0.3, 0.5, 1, Number.NaN].forEach((p) => {
      expect(rainAt(weatherOf('clear'), p)).toBe(0);
      expect(rainAt(weatherOf('haze'), p)).toBe(0);
    });
    [0, 0.3, 0.5, 1].forEach((p) => expect(rainAt(weatherOf('squall'), p)).toBe(1));
    expect(rainAt(weatherOf('squall'), Number.NaN)).toBe(0);
  });
});

describe('Weather in a running Night', () => {
  beforeAll(async () => {
    await initSimulation();
  });

  const inputs: PlayerInput[] = Array.from({ length: 600 }, (_, i) => ({
    ...NEUTRAL_INPUT,
    throttle: i % 90 < 60 ? 1 : 0,
    brake: i % 90 >= 75 ? 1 : 0,
    steer: Math.sin(i / 20),
    handbrake: i % 200 > 180,
  }));

  function play(weather: WeatherKind | undefined): Snapshot {
    const sim = createSimulation({ seed: 11, save: { ...newSave(), night: 4 }, ...(weather ? { weather } : {}) });
    inputs.forEach((input) => sim.tick(input));
    const end = sim.snapshot();
    sim.dispose();
    return end;
  }

  it("reports the seed's Weather in every snapshot, or the one chosen", () => {
    expect(play(undefined).weather).toEqual(weatherFor(11, 4));
    WEATHER_KINDS.forEach((kind) => expect(play(kind).weather.kind).toBe(kind));
    expect(play('squall').rain).toBe(1);
    expect(play('clear').rain).toBe(0);
  });

  it('changes nothing else: the same inputs under any Weather end in exactly the same Night', () => {
    const strip = ({ weather: _w, rain: _r, ...rest }: Snapshot) => rest;
    const clear = strip(play('clear'));
    // Vehicles (so grip), police (so sight), pedestrians and Reports (so Witnesses) are all in the snapshot.
    expect(strip(play('haze'))).toEqual(clear);
    expect(strip(play('squall'))).toEqual(clear);
    expect(clear.vehicles.length).toBeGreaterThan(3);
    expect(clear.pedestrians.length).toBeGreaterThan(0);
  });
});
