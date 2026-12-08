import type { Vec2, Vec3 } from './math';
import type { VehicleColour, VehicleType } from './vehicle-spec';

/** Brine Key's four areas, each with its own character and chase style (see GLOSSARY.md). */
export const DISTRICTS = ['marina', 'motel-strip', 'causeway', 'backroads'] as const;
export type District = (typeof DISTRICTS)[number];

/** An axis-aligned rectangle on the ground plane. */
export interface Rect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** A barrier is a roadblock across a road into a District that is closed tonight. */
export type ObstacleKind = 'building' | 'tree' | 'shed' | 'wall' | 'barrier';

/** A solid box in the world: a building, tree, shed wall, sea wall or rail. */
export interface Obstacle {
  readonly kind: ObstacleKind;
  readonly centre: Vec3;
  readonly halfExtents: Vec3;
  /** Radians about +y. */
  readonly yaw: number;
}

export type Surface = 'asphalt' | 'dirt' | 'bridge';

/** A straight stretch of road, `width` metres wide, centred on the line from `from` to `to`. */
export interface Road {
  readonly from: Vec2;
  readonly to: Vec2;
  readonly width: number;
  readonly surface: Surface;
}

export interface DistrictArea {
  readonly district: District;
  readonly area: Rect;
}

export interface Spawn {
  readonly position: Vec2;
  /** Radians; 0 faces +z. */
  readonly heading: number;
}

/** Where a civilian vehicle is parked at dusk. Type and colour are chosen by seed unless fixed here. */
export interface ParkingSpot {
  readonly spawn: Spawn;
  readonly type?: VehicleType;
  readonly colour?: VehicleColour;
}

/**
 * Places to go cold: a respray shop's bay at the kerb (repaints the car she drives in) or a wardrobe
 * stash on the pavement (a change of clothes).
 */
export interface Service {
  readonly kind: 'respray' | 'wardrobe';
  readonly position: Vec2;
  /** Direction the bay or stash faces along its road. */
  readonly heading: number;
}

/** The static shape of the world the simulation is built from. */
export interface WorldLayout {
  /** The ground spans -halfX..halfX and -halfZ..halfZ. */
  readonly bounds: { readonly halfX: number; readonly halfZ: number };
  readonly obstacles: readonly Obstacle[];
  readonly roads: readonly Road[];
  /** Water is drawn, and kept out by walls in `obstacles`. */
  readonly water: readonly Rect[];
  readonly districts: readonly DistrictArea[];
  /** Places a Night may start, chosen by seed. */
  readonly spawnPoints: readonly Spawn[];
  readonly parkingSpots: readonly ParkingSpot[];
  readonly services: readonly Service[];
  /**
   * The roads traffic, police and Jobs may use tonight: all of `roads` unless Districts are closed,
   * when they stop at the barricades. Rendering always draws `roads`.
   */
  readonly drivableRoads?: readonly Road[];
  /** Districts closed tonight (barricaded, no Jobs). */
  readonly closedDistricts?: readonly District[];
}

/** The roads vehicles may use on this layout tonight. */
export function drivableRoads(layout: WorldLayout): readonly Road[] {
  return layout.drivableRoads ?? layout.roads;
}

export function contains(rect: Rect, x: number, z: number): boolean {
  return x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
}

/** A road along a District's edge lies half in each District: this far over the line still counts as the open side. */
const BORDER_ROAD = 10;

/**
 * The District at a point, or null outside every District (e.g. on a test ground). A District
 * closed tonight has roadblocks at its edge, but the road along that edge is open and lies half
 * inside it: on that road she is in the open District next door, not in the closed one.
 */
export function districtAt(layout: WorldLayout, x: number, z: number): District | null {
  const here = layout.districts.find(({ area }) => contains(area, x, z))?.district ?? null;
  const closed = layout.closedDistricts ?? [];
  if (here === null || !closed.includes(here)) return here;
  const nextDoor = [
    [x - BORDER_ROAD, z],
    [x + BORDER_ROAD, z],
    [x, z - BORDER_ROAD],
    [x, z + BORDER_ROAD],
  ]
    .map(([nx, nz]) => layout.districts.find(({ area }) => contains(area, nx!, nz!))?.district ?? null)
    .find((district) => district !== null && !closed.includes(district));
  return nextDoor ?? here;
}

/** A flat proving ground with a ring of blocks to drive around: for tests and tuning. */
export function testGroundLayout(): WorldLayout {
  const ring = Array.from({ length: 12 }, (_, i): Obstacle => {
    const angle = (i / 12) * Math.PI * 2;
    return {
      kind: 'building',
      centre: { x: Math.sin(angle) * 90, y: 3, z: Math.cos(angle) * 90 },
      halfExtents: { x: 6, y: 3, z: 6 },
      yaw: angle,
    };
  });
  return {
    bounds: { halfX: 250, halfZ: 250 },
    obstacles: ring,
    roads: [],
    water: [],
    districts: [],
    spawnPoints: [{ position: { x: 0, z: 0 }, heading: 0 }],
    parkingSpots: [],
    services: [],
  };
}

/** An empty plane of the given half-size: for tests that need room. */
export function openGroundLayout(half: number): WorldLayout {
  return {
    bounds: { halfX: half, halfZ: half },
    obstacles: [],
    roads: [],
    water: [],
    districts: [],
    spawnPoints: [],
    parkingSpots: [],
    services: [],
  };
}
