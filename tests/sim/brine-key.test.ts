import { describe, expect, it } from 'vitest';
import { HIDING_SPOTS } from '../../src/sim/brine-key/description';
import { afterEach, beforeAll } from 'vitest';
import {
  brineKey,
  createSimulation,
  DISTRICTS,
  districtAt,
  generateBrineKey,
  initSimulation,
  newSave,
  NEUTRAL_INPUT,
  TICK_RATE,
  type Obstacle,
  type Rect,
  type Road,
  type Simulation,
} from '../../src/sim';

const island = brineKey();

function footprint(o: Obstacle): Rect {
  // Every generated building and tree is axis-aligned (yaw 0); walls are checked separately.
  return {
    minX: o.centre.x - o.halfExtents.x,
    maxX: o.centre.x + o.halfExtents.x,
    minZ: o.centre.z - o.halfExtents.z,
    maxZ: o.centre.z + o.halfExtents.z,
  };
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

function distanceToRoad(x: number, z: number, road: Road): number {
  const dx = road.to.x - road.from.x;
  const dz = road.to.z - road.from.z;
  const t = Math.max(0, Math.min(1, ((x - road.from.x) * dx + (z - road.from.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (road.from.x + t * dx), z - (road.from.z + t * dz));
}

const length = (road: Road): number => Math.hypot(road.to.x - road.from.x, road.to.z - road.from.z);
const isOnAnyRoad = (x: number, z: number): boolean =>
  island.roads.some((road) => distanceToRoad(x, z, road) <= road.width / 2);
const blocks = island.obstacles.filter((o) => o.kind === 'building' || o.kind === 'tree' || o.kind === 'shed');
const buildingsIn = (district: string): Obstacle[] =>
  island.obstacles.filter((o) => o.kind === 'building' && districtAt(island, o.centre.x, o.centre.z) === district);
const areaOf = (district: string): number =>
  island.districts
    .filter((d) => d.district === district)
    .reduce((sum, { area }) => sum + (area.maxX - area.minX) * (area.maxZ - area.minZ), 0);

describe('Brine Key', () => {
  it('is generated identically every time', () => {
    expect(JSON.stringify(generateBrineKey())).toBe(JSON.stringify(generateBrineKey()));
    expect(brineKey()).toBe(island);
  });

  it('has all four Districts, and locates points in them', () => {
    expect(new Set(island.districts.map((d) => d.district))).toEqual(new Set(DISTRICTS));
    expect(districtAt(island, -470, 0)).toBe('marina');
    expect(districtAt(island, 0, 0)).toBe('motel-strip');
    expect(districtAt(island, 500, -300)).toBe('causeway');
    expect(districtAt(island, 500, 300)).toBe('backroads');
    expect(districtAt(island, 5000, 0)).toBeNull();
  });

  it('is big enough to take a couple of minutes to cross', () => {
    expect(island.bounds.halfX * 2).toBeGreaterThanOrEqual(1500);
    expect(island.bounds.halfZ * 2).toBeGreaterThanOrEqual(1000);
  });

  it('gives the Causeway a long straight bridge for high-speed chases', () => {
    const bridges = island.roads.filter((r) => r.surface === 'bridge');
    expect(Math.max(...bridges.map(length))).toBeGreaterThanOrEqual(350);
  });

  it('gives the Backroads dirt shortcuts and hiding spots', () => {
    const backroads = island.roads.filter(
      (r) => districtAt(island, (r.from.x + r.to.x) / 2, (r.from.z + r.to.z) / 2) === 'backroads',
    );
    expect(backroads.filter((r) => r.surface === 'dirt').length).toBeGreaterThanOrEqual(4);
    expect(backroads.some((r) => r.from.x !== r.to.x && r.from.z !== r.to.z)).toBe(true);
    expect(island.obstacles.filter((o) => o.kind === 'shed').length).toBeGreaterThanOrEqual(3 * 4);
  });

  it('packs the Motel Strip far more densely than the Backroads', () => {
    const density = (d: string) => buildingsIn(d).length / areaOf(d);
    expect(density('motel-strip')).toBeGreaterThan(density('backroads') * 4);
  });

  it('gives the Marina tighter lanes than the Motel Strip', () => {
    const widest = (d: string) =>
      Math.max(
        ...island.roads
          .filter((r) => districtAt(island, (r.from.x + r.to.x) / 2, (r.from.z + r.to.z) / 2) === d)
          .map((r) => r.width),
      );
    expect(widest('marina')).toBeLessThan(widest('motel-strip'));
    expect(island.water.some((w) => districtAt(island, (w.minX + w.maxX) / 2, (w.minZ + w.maxZ) / 2) === 'marina')).toBe(true);
  });

  it('keeps buildings, trees and sheds off every road, out of the water and apart', () => {
    // Collect violations and assert once: per-pair expect() calls would number in the millions.
    const onRoad: string[] = [];
    const inWater: string[] = [];
    blocks.forEach((block) => {
      const f = footprint(block);
      // Sample the whole outline, so a box straddling a diagonal road between its corners is caught.
      const points: [number, number][] = [[block.centre.x, block.centre.z]];
      for (let x = f.minX; x <= f.maxX; x += 1) points.push([x, f.minZ], [x, f.maxZ]);
      for (let z = f.minZ; z <= f.maxZ; z += 1) points.push([f.minX, z], [f.maxX, z]);
      island.roads.forEach((road) => {
        if (points.some(([x, z]) => distanceToRoad(x, z, road) <= road.width / 2)) {
          onRoad.push(`${block.kind}@${block.centre.x.toFixed(0)},${block.centre.z.toFixed(0)}`);
        }
      });
      if (island.water.some((water) => overlaps(f, water))) inWater.push(`${block.kind}@${block.centre.x},${block.centre.z}`);
    });
    const solid = island.obstacles.filter((o) => o.kind === 'building' || o.kind === 'tree');
    const sorted = [...solid].sort((a, b) => footprint(a).minX - footprint(b).minX);
    const overlapping: string[] = [];
    // Sweep along x so only nearby pairs are compared.
    sorted.forEach((a, i) => {
      const fa = footprint(a);
      for (let j = i + 1; j < sorted.length; j++) {
        const fb = footprint(sorted[j]!);
        if (fb.minX >= fa.maxX) break;
        if (overlaps(fa, fb)) overlapping.push(`${a.centre.x},${a.centre.z}`);
      }
    });
    expect(onRoad).toEqual([]);
    expect(inWater).toEqual([]);
    expect(overlapping).toEqual([]);
  });

  it('walls off every edge of every stretch of water, open only where a bridge crosses', () => {
    const walls = island.obstacles.filter((o) => o.kind === 'wall').map(footprint);
    const bridges = island.roads.filter((r) => r.surface === 'bridge');
    const covered = (x: number, z: number): boolean =>
      walls.some((w) => x >= w.minX - 0.05 && x <= w.maxX + 0.05 && z >= w.minZ - 0.05 && z <= w.maxZ + 0.05) ||
      bridges.some((road) => distanceToRoad(x, z, road) <= road.width / 2);
    const gaps: string[] = [];
    island.water.forEach((w) => {
      for (let x = w.minX; x <= w.maxX; x += 1) {
        if (!covered(x, w.minZ)) gaps.push(`${x},${w.minZ}`);
        if (!covered(x, w.maxZ)) gaps.push(`${x},${w.maxZ}`);
      }
      for (let z = w.minZ; z <= w.maxZ; z += 1) {
        if (!covered(w.minX, z)) gaps.push(`${w.minX},${z}`);
        if (!covered(w.maxX, z)) gaps.push(`${w.maxX},${z}`);
      }
    });
    expect(gaps).toEqual([]);
  });

  it('seals the edge of the world', () => {
    const { halfX, halfZ } = island.bounds;
    const walls = island.obstacles.filter((o) => o.kind === 'wall').map(footprint);
    const sealed = (x: number, z: number) => walls.some((w) => x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ);
    const gaps: string[] = [];
    for (let x = -halfX; x <= halfX; x += 2) {
      if (!sealed(x, halfZ) || !sealed(x, -halfZ)) gaps.push(`x=${x}`);
    }
    for (let z = -halfZ; z <= halfZ; z += 2) {
      if (!sealed(halfX, z) || !sealed(-halfX, z)) gaps.push(`z=${z}`);
    }
    expect(gaps).toEqual([]);
  });

  it('opens every hiding-spot shed toward its stated side and closes the other three', () => {
    const sheds = island.obstacles.filter((o) => o.kind === 'shed');
    const faults: string[] = [];
    HIDING_SPOTS.forEach((spot) => {
      const mine = sheds.filter((o) => Math.abs(o.centre.x - spot.x) < 8 && Math.abs(o.centre.z - spot.z) < 8);
      const sides = {
        // +z is north; +x is west (description.ts compass).
        north: mine.some((o) => o.centre.z > spot.z + 2),
        south: mine.some((o) => o.centre.z < spot.z - 2),
        west: mine.some((o) => o.centre.x > spot.x + 2),
        east: mine.some((o) => o.centre.x < spot.x - 2),
      };
      Object.entries(sides).forEach(([side, walled]) => {
        if (walled === (side === spot.opening)) faults.push(`${spot.x},${spot.z} ${side}`);
      });
    });
    expect(faults).toEqual([]);
  });

  it('puts every spawn point on a road with room for a car', () => {
    expect(island.spawnPoints.length).toBeGreaterThanOrEqual(4);
    island.spawnPoints.forEach(({ position }) => {
      expect(isOnAnyRoad(position.x, position.z)).toBe(true);
      const room: Rect = { minX: position.x - 3, maxX: position.x + 3, minZ: position.z - 3, maxZ: position.z + 3 };
      expect(island.obstacles.some((o) => overlaps(footprint(o), room))).toBe(false);
    });
  });
});

describe('Brine Key parking', () => {
  const spots = island.parkingSpots;

  it('parks plenty of cars to take, in every District', () => {
    expect(spots.length).toBeGreaterThanOrEqual(30);
    DISTRICTS.forEach((d) => {
      expect(spots.filter((p) => districtAt(island, p.spawn.position.x, p.spawn.position.z) === d).length, d).toBeGreaterThanOrEqual(3);
    });
  });

  it('parks them half on the kerb, along the road, clear of buildings and away from junctions and spawns', () => {
    const faults: string[] = [];
    spots.forEach(({ spawn }) => {
      const { x, z } = spawn.position;
      const on = island.roads.filter((road) => distanceToRoad(x, z, road) <= road.width / 2 + 0.5);
      if (on.length !== 1) faults.push(`${x},${z} beside ${on.length} roads`);
      // A car-sized footprint along the road.
      const along = Math.abs(Math.sin(spawn.heading)) > 0.5 ? 'x' : 'z';
      const room: Rect =
        along === 'x'
          ? { minX: x - 2.7, maxX: x + 2.7, minZ: z - 1.1, maxZ: z + 1.1 }
          : { minX: x - 1.1, maxX: x + 1.1, minZ: z - 2.7, maxZ: z + 2.7 };
      if (island.obstacles.some((o) => overlaps(footprint(o), room))) faults.push(`${x},${z} blocked`);
      if (island.spawnPoints.some((p) => Math.hypot(p.position.x - x, p.position.z - z) < 20)) faults.push(`${x},${z} near spawn`);
      const road = on[0];
      if (road) {
        const along = Math.atan2(road.to.x - road.from.x, road.to.z - road.from.z);
        if (Math.abs(Math.sin(spawn.heading - along)) > 0.01) faults.push(`${x},${z} not along road`);
      }
    });
    expect(faults).toEqual([]);
    spots.forEach((a, i) =>
      spots.slice(i + 1).forEach((b) => {
        expect(Math.hypot(a.spawn.position.x - b.spawn.position.x, a.spawn.position.z - b.spawn.position.z)).toBeGreaterThan(8);
      }),
    );
  });
});

describe('Brine Key places to go cold', () => {
  const services = island.services;

  it('has a respray shop in every District and wardrobe stashes too', () => {
    DISTRICTS.forEach((d) => {
      const here = services.filter((v) => districtAt(island, v.position.x, v.position.z) === d);
      expect(here.filter((v) => v.kind === 'respray').length, d).toBeGreaterThanOrEqual(1);
      expect(here.filter((v) => v.kind === 'wardrobe').length, d).toBeGreaterThanOrEqual(1);
    });
  });

  it('puts bays at the kerb and stashes on the pavement, clear of buildings and parked cars', () => {
    const faults: string[] = [];
    services.forEach((v) => {
      const { x, z } = v.position;
      const nearest = Math.min(...island.roads.map((r) => distanceToRoad(x, z, r) - r.width / 2));
      const expected = v.kind === 'respray' ? 0.35 : 1.6;
      if (Math.abs(nearest - expected) > 0.05) faults.push(`${v.kind} at ${x},${z} is ${nearest.toFixed(2)} m from the kerb`);
      const room: Rect = { minX: x - 1.2, maxX: x + 1.2, minZ: z - 1.2, maxZ: z + 1.2 };
      if (island.obstacles.some((o) => overlaps(footprint(o), room))) faults.push(`${v.kind} at ${x},${z} is blocked`);
      if (island.parkingSpots.some((p) => Math.hypot(p.spawn.position.x - x, p.spawn.position.z - z) < 15)) {
        faults.push(`${v.kind} at ${x},${z} has a car parked on it`);
      }
    });
    expect(faults).toEqual([]);
  });
});

describe('Brine Key physics', () => {
  const live: Simulation[] = [];
  beforeAll(async () => {
    await initSimulation();
  });
  afterEach(() => live.splice(0).forEach((sim) => sim.dispose()));

  const driveFlatOut = (x: number, z: number, heading: number, seconds: number) => {
    const sim = createSimulation({ seed: 1, save: newSave(), spawn: { position: { x, z }, heading } });
    live.push(sim);
    return Array.from({ length: seconds * TICK_RATE }, (_, i) => {
      sim.tick(i < TICK_RATE ? NEUTRAL_INPUT : { ...NEUTRAL_INPUT, throttle: 1 });
      return sim.snapshot().protagonist.position;
    });
  };

  it('stops a car driven at the harbour before it reaches the water', () => {
    // From the quay road, facing the basin (it lies at lower x, so face -x).
    const basin = island.water[0]!;
    const path = driveFlatOut(-585, 0, -Math.PI / 2, 6);
    expect(path.some((p) => p.x < basin.maxX)).toBe(false);
  });

  it('keeps a car inside the edge of the world', () => {
    const path = driveFlatOut(20, 440, 0, 8);
    expect(Math.max(...path.map((p) => p.z))).toBeLessThan(island.bounds.halfZ);
  });
});
