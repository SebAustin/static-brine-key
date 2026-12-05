import type { Obstacle, ParkingSpot, Rect, Road, WorldLayout } from '../layout';
import { nextRandom } from '../rng';
import {
  BLOCK_STYLES,
  BOUNDS,
  DISTRICT_AREAS,
  HIDING_SPOTS,
  ROADS,
  SERVICE_SITES,
  SPAWN_POINTS,
  WATER,
  type BlockStyle,
} from './description';
import { kerbParkingOffset, pavementOffset } from '../road-graph';
import type { Service } from '../layout';
import { expand, rectsOverlap, roadToRectDistance, subtractIntervals } from './geometry';

/** Brine Key is the same island every Night: generation always uses this seed. */
const ISLAND_SEED = 0x5eab12e;
const ROAD_MARGIN = 2.5;
const WATER_MARGIN = 3;
const BLOCK_GAP = 1.5;
const SEA_WALL = { height: 1.2, thickness: 1 };
const RAIL = { height: 0.9, thickness: 0.4 };
const PERIMETER = { height: 3, thickness: 2 };
const SHED = { width: 7, depth: 9, height: 3.2, wall: 0.4 };
/** Parking uses its own random stream so adding cars never moves a building. */
const PARKING_SEED = 0x9a4c1d;
const PARKING_STEP = 85;
const PARKING_KEEP = 0.55;
const JUNCTION_CLEARANCE = 10;
const SPAWN_CLEARANCE = 25;

type Random = () => number;

function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    const step = nextRandom(state);
    state = step.state;
    return step.value;
  };
}

const between = (random: Random, [min, max]: readonly [number, number]): number => min + random() * (max - min);

const box = (kind: Obstacle['kind'], x: number, z: number, hx: number, hz: number, height: number): Obstacle => ({
  kind,
  centre: { x, y: height / 2, z },
  halfExtents: { x: hx, y: height / 2, z: hz },
  yaw: 0,
});

function wallAlongX(x0: number, x1: number, z: number, wall: { height: number; thickness: number }): Obstacle {
  return box('wall', (x0 + x1) / 2, z, (x1 - x0) / 2, wall.thickness / 2, wall.height);
}

function wallAlongZ(z0: number, z1: number, x: number, wall: { height: number; thickness: number }): Obstacle {
  return box('wall', x, (z0 + z1) / 2, wall.thickness / 2, (z1 - z0) / 2, wall.height);
}

function perimeterWalls(): Obstacle[] {
  const { halfX: hx, halfZ: hz } = BOUNDS;
  return [
    wallAlongX(-hx, hx, hz, PERIMETER),
    wallAlongX(-hx, hx, -hz, PERIMETER),
    wallAlongZ(-hz, hz, hx, PERIMETER),
    wallAlongZ(-hz, hz, -hx, PERIMETER),
  ];
}

/**
 * Where a bridge crosses the line x = const (or z = const): the interval to leave open in the
 * sea wall. Only bridges open the wall; a road that merely ends at the water stays walled off.
 */
function crossingCuts(roads: readonly Road[], axis: 'x' | 'z', at: number): [number, number][] {
  const other = axis === 'x' ? 'z' : 'x';
  return roads
    .filter((road) => road.surface === 'bridge')
    .flatMap((road): [number, number][] => {
      const a = road.from[axis];
      const b = road.to[axis];
      if (a === b || Math.min(a, b) > at || Math.max(a, b) < at) return [];
      const t = (at - a) / (b - a);
      const c = road.from[other] + t * (road.to[other] - road.from[other]);
      // A road crossing at an angle cuts a wider slice of the wall.
      const along = Math.abs(b - a) / Math.sqrt((b - a) ** 2 + (road.to[other] - road.from[other]) ** 2);
      const half = road.width / 2 / along + 0.5;
      return [[c - half, c + half]];
    });
}

function assertBridgesAxisAligned(roads: readonly Road[]): void {
  roads
    .filter((road) => road.surface === 'bridge' && road.from.x !== road.to.x && road.from.z !== road.to.z)
    .forEach((road) => {
      throw new Error(`Bridges must run along x or z for their rails: ${JSON.stringify(road)}`);
    });
}

/** Low walls round every stretch of water, open only where a road crosses; rails along bridges. */
function waterWalls(water: readonly Rect[], roads: readonly Road[]): Obstacle[] {
  const edges = water.flatMap((w) => [
    ...subtractIntervals(w.minX, w.maxX, crossingCuts(roads, 'z', w.minZ)).map(([a, b]) => wallAlongX(a, b, w.minZ, SEA_WALL)),
    ...subtractIntervals(w.minX, w.maxX, crossingCuts(roads, 'z', w.maxZ)).map(([a, b]) => wallAlongX(a, b, w.maxZ, SEA_WALL)),
    ...subtractIntervals(w.minZ, w.maxZ, crossingCuts(roads, 'x', w.minX)).map(([a, b]) => wallAlongZ(a, b, w.minX, SEA_WALL)),
    ...subtractIntervals(w.minZ, w.maxZ, crossingCuts(roads, 'x', w.maxX)).map(([a, b]) => wallAlongZ(a, b, w.maxX, SEA_WALL)),
  ]);
  const rails = roads
    .filter((road) => road.surface === 'bridge')
    .flatMap((road) => {
      const offset = road.width / 2 + RAIL.thickness / 2;
      if (road.from.z === road.to.z) {
        const [x0, x1] = [Math.min(road.from.x, road.to.x), Math.max(road.from.x, road.to.x)];
        return [wallAlongX(x0, x1, road.from.z - offset, RAIL), wallAlongX(x0, x1, road.from.z + offset, RAIL)];
      }
      const [z0, z1] = [Math.min(road.from.z, road.to.z), Math.max(road.from.z, road.to.z)];
      return [wallAlongZ(z0, z1, road.from.x - offset, RAIL), wallAlongZ(z0, z1, road.from.x + offset, RAIL)];
    });
  return [...edges, ...rails];
}

/**
 * A three-sided shed a car can hide in, open toward `opening`.
 * Compass: +z is north and, seen from above with north up, +x is west (see description.ts).
 */
function shed(spot: (typeof HIDING_SPOTS)[number]): { walls: Obstacle[]; footprint: Rect } {
  const { width, depth, height, wall: t } = SHED;
  const opensNorthSouth = spot.opening === 'north' || spot.opening === 'south';
  const hx = (opensNorthSouth ? width : depth) / 2;
  const hz = (opensNorthSouth ? depth : width) / 2;
  const f: Rect = { minX: spot.x - hx, maxX: spot.x + hx, minZ: spot.z - hz, maxZ: spot.z + hz };
  const atMinZ = box('shed', spot.x, f.minZ + t / 2, hx, t / 2, height);
  const atMaxZ = box('shed', spot.x, f.maxZ - t / 2, hx, t / 2, height);
  const atMinX = box('shed', f.minX + t / 2, spot.z, t / 2, hz, height);
  const atMaxX = box('shed', f.maxX - t / 2, spot.z, t / 2, hz, height);
  const walls = {
    north: [atMinZ, atMinX, atMaxX],
    south: [atMaxZ, atMinX, atMaxX],
    west: [atMinX, atMinZ, atMaxZ],
    east: [atMaxX, atMinZ, atMaxZ],
  }[spot.opening];
  return { walls, footprint: f };
}

function isClear(footprint: Rect, area: Rect, placed: readonly Rect[]): boolean {
  const inner = expand(area, -2);
  if (footprint.minX < inner.minX || footprint.maxX > inner.maxX || footprint.minZ < inner.minZ || footprint.maxZ > inner.maxZ) {
    return false;
  }
  if (ROADS.some((road) => roadToRectDistance(road, footprint) < road.width / 2 + ROAD_MARGIN)) return false;
  if (WATER.some((w) => rectsOverlap(footprint, expand(w, WATER_MARGIN)))) return false;
  return !placed.some((p) => rectsOverlap(footprint, expand(p, BLOCK_GAP)));
}

function fillArea(area: Rect, style: BlockStyle, random: Random, placed: Rect[]): Obstacle[] {
  const out: Obstacle[] = [];
  for (let x = area.minX + style.spacing / 2; x < area.maxX; x += style.spacing) {
    for (let z = area.minZ + style.spacing / 2; z < area.maxZ; z += style.spacing) {
      // Draw every value for every candidate so one rejection doesn't reshuffle the rest of the island.
      const keep = random() < style.fill;
      const cx = x + (random() - 0.5) * style.spacing * 0.5;
      const cz = z + (random() - 0.5) * style.spacing * 0.5;
      const hx = between(random, style.halfSize);
      const hz = between(random, style.halfSize);
      const height = between(random, style.height);
      if (!keep) continue;
      const footprint: Rect = { minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz };
      if (!isClear(footprint, area, placed)) continue;
      placed.push(footprint);
      out.push(box(style.kind, cx, cz, hx, hz, height));
    }
  }
  return out;
}

/** Respray bays at the kerb and wardrobe stashes on the pavement, from their sites in the description. */
function services(): Service[] {
  return SERVICE_SITES.map((site) => {
    const road = ROADS[site.road]!;
    const dx = road.to.x - road.from.x;
    const dz = road.to.z - road.from.z;
    const length = Math.sqrt(dx * dx + dz * dz);
    const [ux, uz] = [dx / length, dz / length];
    // The right-hand side of the road's direction: facing +z, right is -x.
    const [rx, rz] = [-uz, ux];
    const offset = (site.kind === 'respray' ? kerbParkingOffset(road) : pavementOffset(road)) * site.side;
    return {
      kind: site.kind,
      position: { x: road.from.x + ux * site.along + rx * offset, z: road.from.z + uz * site.along + rz * offset },
      heading: Math.atan2(ux, uz),
    };
  });
}

/** Parking stays this far from a respray bay or stash, so they are never blocked. */
const SERVICE_CLEARANCE = 18;

function distanceToRoadLine(x: number, z: number, road: Road): number {
  return roadToRectDistance(road, { minX: x, maxX: x, minZ: z, maxZ: z });
}

/**
 * Civilian cars parked at the kerb along straight roads, alternating sides, away from junctions,
 * spawn points and each other. Bridges stay clear.
 */
function parkingSpots(roads: readonly Road[], obstacles: readonly Obstacle[], sites: readonly Service[]): ParkingSpot[] {
  const random = createRandom(PARKING_SEED);
  return roads
    .filter((road) => road.surface !== 'bridge')
    .filter((road) => road.from.x === road.to.x || road.from.z === road.to.z)
    .flatMap((road, roadIndex) => {
      const dx = road.to.x - road.from.x;
      const dz = road.to.z - road.from.z;
      const length = Math.sqrt(dx * dx + dz * dz);
      const [ux, uz] = [dx / length, dz / length];
      const heading = Math.atan2(ux, uz);
      const spots: ParkingSpot[] = [];
      for (let along = PARKING_STEP / 2; along < length - 10; along += PARKING_STEP) {
        const keep = random() < PARKING_KEEP;
        const side = (roadIndex + Math.round(along / PARKING_STEP)) % 2 === 0 ? 1 : -1;
        if (!keep) continue;
        const inset = kerbParkingOffset(road);
        const x = road.from.x + ux * along + -uz * inset * side;
        const z = road.from.z + uz * along + ux * inset * side;
        const nearJunction = roads.some(
          (other) => other !== road && distanceToRoadLine(x, z, other) < other.width / 2 + JUNCTION_CLEARANCE,
        );
        const nearSpawn = SPAWN_POINTS.some((p) => (p.position.x - x) ** 2 + (p.position.z - z) ** 2 < SPAWN_CLEARANCE ** 2);
        // The car's footprint (generous, any type) must not touch a building, tree or shed.
        const footprint = expand({ minX: x, maxX: x, minZ: z, maxZ: z }, 2.8);
        const blocked = obstacles.some((o) =>
          rectsOverlap(footprint, {
            minX: o.centre.x - o.halfExtents.x,
            maxX: o.centre.x + o.halfExtents.x,
            minZ: o.centre.z - o.halfExtents.z,
            maxZ: o.centre.z + o.halfExtents.z,
          }),
        );
        const nearService = sites.some((v) => (v.position.x - x) ** 2 + (v.position.z - z) ** 2 < SERVICE_CLEARANCE ** 2);
        if (nearJunction || nearSpawn || blocked || nearService) continue;
        spots.push({ spawn: { position: { x, z }, heading } });
      }
      return spots;
    });
}

/** Generate Brine Key from its description. Pure and deterministic; prefer the cached brineKey(). */
export function generateBrineKey(): WorldLayout {
  assertBridgesAxisAligned(ROADS);
  const random = createRandom(ISLAND_SEED);
  const sheds = HIDING_SPOTS.map(shed);
  const placed: Rect[] = sheds.map((s) => expand(s.footprint, 4));
  const blocks = DISTRICT_AREAS.flatMap(({ district, area }) =>
    BLOCK_STYLES[district].flatMap((style) => fillArea(area, style, random, placed)),
  );
  const obstacles = [...perimeterWalls(), ...waterWalls(WATER, ROADS), ...sheds.flatMap((s) => s.walls), ...blocks];
  const sites = services();
  return {
    bounds: BOUNDS,
    roads: ROADS,
    water: WATER,
    districts: DISTRICT_AREAS,
    spawnPoints: SPAWN_POINTS,
    parkingSpots: parkingSpots(ROADS, obstacles, sites),
    services: sites,
    obstacles,
  };
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

let cached: WorldLayout | undefined;

/** The Brine Key layout. Generated once, deterministically, then shared (it is deeply frozen). */
export function brineKey(): WorldLayout {
  cached ??= deepFreeze(generateBrineKey());
  return cached;
}
