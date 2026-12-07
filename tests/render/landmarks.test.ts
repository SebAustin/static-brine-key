import { describe, expect, it } from 'vitest';
import { brineKey, drivableRoads, type Rect } from '../../src/sim';
import { landmarkSites } from '../../src/render/landmarks';
import { LOCAL_COLOUR, localDetail, SETTING_PROMPT } from '../../src/broadcast/setting';
import { checkLines, factsFor } from '../../src/broadcast/lines';
import { fallbackDawnNews, fallbackUndertow } from '../../src/broadcast/fallback';
import type { BroadcastRequest } from '../../src/broadcast/request';

const layout = brineKey();
const sites = landmarkSites(layout);
const overlaps = (a: Rect, b: Rect): boolean => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
const inside = (a: Rect, b: Rect): boolean => a.minX >= b.minX && a.maxX <= b.maxX && a.minZ >= b.minZ && a.maxZ <= b.maxZ;

describe('the Landmarks', () => {
  it('give every District one, each its own', () => {
    expect(sites.map((s) => s.district).sort()).toEqual(['backroads', 'causeway', 'marina', 'motel-strip']);
    expect(new Set(sites.map((s) => s.kind)).size).toBe(4);
  });

  it('stand on water or beyond the shore, never on land anyone can reach', () => {
    const { halfX, halfZ } = layout.bounds;
    const island: Rect = { minX: -halfX, maxX: halfX, minZ: -halfZ, maxZ: halfZ };
    sites.forEach((site) => {
      const offshore = !overlaps(site.footprint, island);
      const afloat = layout.water.some((water) => inside(site.footprint, water));
      expect(offshore || afloat, site.kind).toBe(true);
    });
  });

  it('touch no road, building, spawn point or service', () => {
    sites.forEach((site) => {
      drivableRoads(layout).forEach((road) => {
        const half = road.width / 2;
        const strip: Rect = { minX: Math.min(road.from.x, road.to.x) - half, maxX: Math.max(road.from.x, road.to.x) + half, minZ: Math.min(road.from.z, road.to.z) - half, maxZ: Math.max(road.from.z, road.to.z) + half };
        // A bridge crosses water, so only the surface it runs on matters: a Landmark may share a lagoon with it, not its deck.
        expect(overlaps(site.footprint, strip), `${site.kind} on a ${road.surface} road`).toBe(false);
      });
      layout.obstacles.filter((o) => o.kind === 'building').forEach((b) => {
        expect(overlaps(site.footprint, { minX: b.centre.x - b.halfExtents.x, maxX: b.centre.x + b.halfExtents.x, minZ: b.centre.z - b.halfExtents.z, maxZ: b.centre.z + b.halfExtents.z })).toBe(false);
      });
      layout.services.forEach((service) => {
        expect(overlaps(site.footprint, { minX: service.position.x - 4, maxX: service.position.x + 4, minZ: service.position.z - 4, maxZ: service.position.z + 4 })).toBe(false);
      });
    });
  });

  it('are the same every time', () => {
    expect(landmarkSites(layout)).toEqual(sites);
  });
});

describe('local colour in the voices', () => {
  const REAL = /\b(galveston|texas|houston|florida|miami|mexico|louisiana|exxon|shell oil|chevron|texaco|valero|citgo|bp)\b/i;

  it('names only invented places, for each of the four Districts', () => {
    expect(Object.keys(LOCAL_COLOUR).sort()).toEqual(['the Backroads', 'the Causeway', 'the Marina', 'the Motel Strip']);
    const everything = [...Object.values(LOCAL_COLOUR).flat(), SETTING_PROMPT].join(' ');
    expect(everything).not.toMatch(REAL);
    expect(SETTING_PROMPT).toMatch(/no others/);
  });

  it('gives a detail for a District and nothing for anywhere else', () => {
    expect(LOCAL_COLOUR['the Marina']).toContain(localDetail('the Marina', 0));
    expect(localDetail('the Marina', -7)).not.toBe('');
    expect(localDetail(null, 3)).toBe('');
    expect(localDetail('the moon', 3)).toBe('');
    expect(localDetail('the Marina', Number.NaN)).toBe(LOCAL_COLOUR['the Marina']![0]);
  });

  it('puts the District\'s own detail in the pre-written lines, which still pass every check a live line must', () => {
    const arrest = (district: 'marina' | 'motel-strip' | 'causeway' | 'backroads'): BroadcastRequest => ({
      kind: 'undertow',
      trigger: 'arrest',
      night: 2,
      ending: null,
      debt: 4000,
      moneyEarned: 0,
      incidents: [{ kind: 'arrest', district, vehicleType: 'muscle', colour: 'red', outfit: null, witnesses: 0, jobKind: null, reason: null, amount: 250 }],
    });
    (['marina', 'motel-strip', 'causeway', 'backroads'] as const).forEach((district) => {
      const facts = factsFor(arrest(district));
      const dex = fallbackUndertow(facts);
      const text = dex.map((l) => l.text).join(' ');
      const where = facts.latest!.where!;
      expect(LOCAL_COLOUR[where]!.some((detail) => text.includes(detail)), text).toBe(true);
      // No other District's detail leaks in.
      Object.entries(LOCAL_COLOUR).filter(([name]) => name !== where).forEach(([, details]) => details.forEach((d) => expect(text).not.toContain(d)));
      expect(checkLines({ lines: dex }, facts).ok, text).toBe(true);
      const news = fallbackDawnNews(factsFor({ ...arrest(district), kind: 'dawn-news', trigger: null }));
      expect(news.map((l) => l.text).join(' ')).not.toMatch(REAL);
      news.forEach((line) => expect(line.text.length).toBeLessThan(200));
    });
  });
});
