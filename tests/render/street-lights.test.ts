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

  it('never stand in any road, in a junction or a side street', () => {
    sites.forEach((site) => {
      const onRoad = layout.roads.filter((road) => {
        if (road.surface === 'bridge') return false;
        const dx = road.to.x - road.from.x;
        const dz = road.to.z - road.from.z;
        const t = Math.min(1, Math.max(0, ((site.x - road.from.x) * dx + (site.z - road.from.z) * dz) / (dx * dx + dz * dz)));
        return Math.hypot(site.x - (road.from.x + dx * t), site.z - (road.from.z + dz * t)) < road.width / 2;
      });
      expect(onRoad, `lamp at ${site.x.toFixed(0)}, ${site.z.toFixed(0)}`).toEqual([]);
    });
  });

  it('stand on the bridge deck, not in the water beside it', () => {
    const bridges = layout.roads.filter((road) => road.surface === 'bridge');
    expect(bridges.length).toBeGreaterThan(0);
    const afloat = sites.filter((site) => layout.water.some((w) => site.x > w.minX && site.x < w.maxX && site.z > w.minZ && site.z < w.maxZ));
    expect(afloat.length).toBeGreaterThan(0);
    afloat.forEach((site) => {
      const onDeck = bridges.some((road) => Math.abs(site.z - road.from.z) < road.width / 2 && site.x >= Math.min(road.from.x, road.to.x) && site.x <= Math.max(road.from.x, road.to.x));
      expect(onDeck, `lamp at ${site.x.toFixed(0)}, ${site.z.toFixed(0)}`).toBe(true);
    });
  });

  it('stand off the carriageway, with their light landing on it', () => {
    sites.forEach((site) => {
      const reach = Math.hypot(site.x - site.poolX, site.z - site.poolZ);
      expect(reach).toBeGreaterThan(1);
      expect(reach).toBeLessThan(LAMP_SPACING);
    });
  });
});
