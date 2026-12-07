import { describe, expect, it } from 'vitest';
import { brineKey } from '../../src/sim';
import { LAMP_SPACING, lampSites } from '../../src/render/street-lights';

describe('street lamps', () => {
  const layout = brineKey();
  const sites = lampSites(layout);

  it('stand along the paved roads and never on dirt', () => {
    expect(sites.length).toBeGreaterThan(50);
    const dirt = { ...layout, roads: layout.roads.filter((road) => road.surface === 'dirt') };
    expect(dirt.roads.length).toBeGreaterThan(0);
    expect(lampSites(dirt)).toEqual([]);
  });

  it('are the same every time, so a seed replays the same streets', () => {
    expect(lampSites(layout)).toEqual(sites);
  });

  it('stand off the carriageway, with their light landing on it', () => {
    sites.forEach((site) => {
      const reach = Math.hypot(site.x - site.poolX, site.z - site.poolZ);
      expect(reach).toBeGreaterThan(1.4);
      expect(reach).toBeLessThan(LAMP_SPACING);
    });
  });
});
