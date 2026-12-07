import { describe, expect, it } from 'vitest';
import { ambientMix, darkness, shoreDistance, SURF_REACH, type AmbientScene } from '../../src/audio/ambient-mix';
import { ambienceWanted, DEFAULT_VOLUMES, VOLUME_CHANNELS, VOLUME_LABELS } from '../../src/app/settings';
import { brineKey } from '../../src/sim';

const scene = (over: Partial<AmbientScene> = {}): AmbientScene => ({ district: 'motel-strip', shore: 400, driving: false, speed: 0, nightProgress: 0.5, ...over });

describe('what Brine Key sounds like from where Rosa stands', () => {
  it('has surf at the water, fading to nothing inland', () => {
    expect(ambientMix(scene({ shore: 0 })).surf).toBe(1);
    expect(ambientMix(scene({ shore: SURF_REACH / 2 })).surf).toBeGreaterThan(0);
    expect(ambientMix(scene({ shore: SURF_REACH / 2 })).surf).toBeLessThan(0.5);
    expect(ambientMix(scene({ shore: SURF_REACH })).surf).toBe(0);
    expect(ambientMix(scene({ shore: 5000 })).surf).toBe(0);
  });

  it('gives each District its own voice', () => {
    const at = (district: AmbientScene['district']) => ambientMix(scene({ district }));
    // Traffic belongs to the Motel Strip, wind to the Causeway, insects to the Backroads, gulls to the Marina.
    expect(at('motel-strip').traffic).toBeGreaterThan(at('backroads').traffic * 3);
    expect(at('causeway').wind).toBeGreaterThan(at('motel-strip').wind);
    expect(at('backroads').insects).toBeGreaterThan(at('marina').insects * 3);
    expect(at('causeway').insects).toBe(0);
    expect(ambientMix(scene({ district: 'marina', nightProgress: 0 })).gulls).toBeGreaterThan(ambientMix(scene({ district: 'backroads', nightProgress: 0 })).gulls);
    // Beyond every District there is still something to hear.
    expect(at(null).wind).toBeGreaterThan(0);
  });

  it('follows the hour: gulls at dusk and dawn, insects in the dark, a quieter town in the small hours', () => {
    expect(darkness(0)).toBe(0);
    expect(darkness(0.5)).toBe(1);
    expect(darkness(1)).toBe(0);
    const dusk = ambientMix(scene({ district: 'marina', shore: 10, nightProgress: 0 }));
    const midnight = ambientMix(scene({ district: 'marina', shore: 10, nightProgress: 0.5 }));
    expect(dusk.gulls).toBeGreaterThan(midnight.gulls * 4);
    expect(midnight.insects).toBeGreaterThan(dusk.insects);
    expect(midnight.traffic).toBeLessThan(dusk.traffic);
    expect(midnight.traffic).toBeGreaterThan(0);
  });

  it('is muffled inside a vehicle, where speed adds wind', () => {
    const onFoot = ambientMix(scene());
    const parked = ambientMix(scene({ driving: true }));
    const fast = ambientMix(scene({ driving: true, speed: 30 }));
    expect(onFoot.muffle).toBe(0);
    expect(parked.muffle).toBe(1);
    expect(fast.wind).toBeGreaterThan(parked.wind);
    // Reversing fast is as windy as driving fast; running on foot adds nothing.
    expect(ambientMix(scene({ driving: true, speed: -30 })).wind).toBe(fast.wind);
    expect(ambientMix(scene({ speed: 30 })).wind).toBe(onFoot.wind);
  });

  it('keeps every level between 0 and 1, whatever it is given', () => {
    const wild = [Number.NaN, -5, 0, 0.5, 1, 9, Number.POSITIVE_INFINITY];
    wild.forEach((n) =>
      (['marina', 'motel-strip', 'causeway', 'backroads', null] as const).forEach((district) => {
        Object.values(ambientMix({ district, shore: n, driving: true, speed: n, nightProgress: n })).forEach((level) => {
          expect(level).toBeGreaterThanOrEqual(0);
          expect(level).toBeLessThanOrEqual(1);
        });
      }),
    );
  });
});

describe('distance to the water', () => {
  const layout = brineKey();

  it('is zero in the water and grows inland', () => {
    const water = layout.water[0]!;
    const cx = (water.minX + water.maxX) / 2;
    const cz = (water.minZ + water.maxZ) / 2;
    expect(shoreDistance(layout, cx, cz)).toBe(0);
    expect(shoreDistance(layout, water.maxX + 12, cz)).toBeLessThanOrEqual(12);
  });

  it('counts the sea round the island', () => {
    expect(shoreDistance(layout, layout.bounds.halfX, 0)).toBe(0);
    expect(shoreDistance(layout, layout.bounds.halfX + 50, 0)).toBe(0);
    expect(shoreDistance({ ...layout, water: [] }, 0, 0)).toBe(Math.min(layout.bounds.halfX, layout.bounds.halfZ));
  });
});

describe('the Ambience setting', () => {
  it('is a volume channel of its own, with a label and a default', () => {
    expect(VOLUME_CHANNELS).toContain('ambience');
    expect(VOLUME_LABELS.ambience).toMatch(/Ambience/);
    expect(DEFAULT_VOLUMES.ambience).toBeGreaterThan(0);
  });

  it('can be switched off from the URL, like the music', () => {
    expect(ambienceWanted('?ambience=off')).toBe(false);
    expect(ambienceWanted('?music=off')).toBe(true);
    expect(ambienceWanted('')).toBe(true);
  });
});
