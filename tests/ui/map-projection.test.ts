import { describe, expect, it } from 'vitest';
import { arrowAngle, districtLabel, mapProjection } from '../../src/ui/map-projection';

const bounds = { halfX: 800, halfZ: 500 };

describe('map projection', () => {
  it('draws north (+z) up, and +x on the left as seen from above', () => {
    const p = mapProjection(bounds, 1600, 1000);
    expect(p.toMap(0, 0)).toEqual({ x: 800, y: 500 });
    expect(p.toMap(0, 500).y).toBe(0);
    expect(p.toMap(800, 0).x).toBe(0);
    expect(p.toMap(-800, 0).x).toBe(1600);
  });

  it('fits the island inside the canvas without stretching it', () => {
    const p = mapProjection(bounds, 400, 400);
    expect(p.scale).toBeCloseTo(400 / 1600, 6);
    const corner = p.toMap(800, 500);
    const opposite = p.toMap(-800, -500);
    expect(opposite.x - corner.x).toBeCloseTo(400, 6);
    expect(opposite.y - corner.y).toBeCloseTo(250, 6);
  });

  it('points the player arrow the way the car faces on the map', () => {
    expect(arrowAngle(0)).toBeCloseTo(0);
    // Facing +x appears as facing left on the map.
    expect(Math.sin(arrowAngle(Math.PI / 2))).toBeCloseTo(-1);
  });

  it('names Districts for display', () => {
    expect(districtLabel('motel-strip')).toBe('Motel Strip');
    expect(districtLabel(null)).toBe('');
  });
});
