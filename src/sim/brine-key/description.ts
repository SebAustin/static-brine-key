import type { District, Rect, Road, Spawn, Surface } from '../layout';

/**
 * The hand-authored shape of Brine Key: where the Districts, roads and water are.
 * Buildings, trees and walls are generated from this (see generate.ts).
 *
 * Axes: +z is north, +y is up. Seen from above with north up, +x points west, so the
 * Marina (negative x) lies to the east and the Backroads (positive x) to the west.
 */

export const BOUNDS = { halfX: 820, halfZ: 520 } as const;

export const DISTRICT_AREAS: readonly { district: District; area: Rect }[] = [
  { district: 'marina', area: { minX: -820, maxX: -340, minZ: -520, maxZ: 520 } },
  { district: 'motel-strip', area: { minX: -340, maxX: 260, minZ: -520, maxZ: 520 } },
  { district: 'causeway', area: { minX: 260, maxX: 820, minZ: -520, maxZ: -60 } },
  { district: 'backroads', area: { minX: 260, maxX: 820, minZ: -60, maxZ: 520 } },
];

export const WATER: readonly Rect[] = [
  // Marina harbour basin.
  { minX: -790, maxX: -600, minZ: -380, maxZ: 300 },
  // Causeway lagoon, crossed by the bridge.
  { minX: 300, maxX: 690, minZ: -470, maxZ: -130 },
  // Backroads swamp ponds.
  { minX: 440, maxX: 520, minZ: 150, maxZ: 230 },
  { minX: 470, maxX: 560, minZ: 330, maxZ: 410 },
];

const road = (fx: number, fz: number, tx: number, tz: number, width: number, surface: Surface = 'asphalt'): Road => ({
  from: { x: fx, z: fz },
  to: { x: tx, z: tz },
  width,
  surface,
});

const MARINA_LANE = 7;
const AVENUE = 12;
const STREET = 10;
const DIRT = 8;

export const ROADS: readonly Road[] = [
  // The Strip: the boulevard across the island.
  road(-585, 0, 780, 0, 18),

  // Marina: quay road beside the basin, harbour roads, and a tight grid of lanes.
  road(-585, -485, -585, 485, 8),
  road(-790, 460, -340, 460, 8),
  road(-790, -460, -340, -460, 8),
  ...[-530, -470, -410].map((x) => road(x, -485, x, 485, MARINA_LANE)),
  ...[-400, -300, -200, -100, 100, 200, 300, 400].map((z) => road(-585, z, -340, z, MARINA_LANE)),

  // Motel Strip: avenues and streets in a dense grid.
  ...[-340, -220, -100, 20, 140, 260].map((x) => road(x, -485, x, 485, AVENUE)),
  ...[-485, -360, -240, -120, 120, 240, 360, 485].map((z) => road(-340, z, 260, z, STREET)),

  // Causeway: the long bridge over the lagoon, the shore road, the islet road and the south road.
  road(260, -300, 300, -300, 14),
  road(300, -300, 690, -300, 14, 'bridge'),
  road(690, -300, 745, -300, 14),
  road(260, -95, 745, -95, AVENUE),
  road(745, -485, 745, -95, STREET),
  road(260, -485, 745, -485, STREET),

  // Backroads: dirt tracks and diagonal shortcuts.
  road(420, 0, 420, 485, DIRT, 'dirt'),
  road(640, 0, 640, 485, DIRT, 'dirt'),
  road(260, 270, 780, 270, DIRT, 'dirt'),
  road(260, 485, 780, 485, DIRT, 'dirt'),
  road(780, 0, 780, 485, DIRT, 'dirt'),
  road(420, 0, 640, 270, DIRT, 'dirt'),
  road(260, 485, 420, 270, DIRT, 'dirt'),
  road(640, 485, 780, 270, DIRT, 'dirt'),
];

/** Open-sided sheds a car can tuck into, each with its opening facing a road. */
export const HIDING_SPOTS: readonly { x: number; z: number; opening: 'north' | 'south' | 'east' | 'west' }[] = [
  { x: 340, z: 40, opening: 'south' },
  { x: 560, z: 440, opening: 'north' },
  { x: 720, z: 40, opening: 'south' },
  { x: 720, z: 440, opening: 'north' },
];

// Headings: 0 faces +z (north); π/2 faces +x, which is west on this island's compass.
const NORTH = 0;
const WEST = Math.PI / 2;

/**
 * Starting points, each in the right-hand lane for its heading (not on the centre line, which
 * would block traffic both ways). Facing north the right-hand lane is at lower x; facing west
 * (+x) it is at higher z.
 */
export const SPAWN_POINTS: readonly Spawn[] = [
  { position: { x: -200, z: 4.5 }, heading: WEST },
  { position: { x: -471.75, z: -50 }, heading: NORTH },
  { position: { x: 17, z: 200 }, heading: NORTH },
  { position: { x: 418, z: 100 }, heading: NORTH },
  { position: { x: 400, z: -92 }, heading: WEST },
  { position: { x: -103, z: -300 }, heading: NORTH },
];

/** How each District fills the land between its roads. */
export interface BlockStyle {
  readonly kind: 'building' | 'tree';
  /** Candidate spacing in metres: smaller is denser. */
  readonly spacing: number;
  readonly halfSize: readonly [min: number, max: number];
  readonly height: readonly [min: number, max: number];
  /** Chance a candidate is placed at all. */
  readonly fill: number;
}

export const BLOCK_STYLES: Readonly<Record<District, readonly BlockStyle[]>> = {
  marina: [{ kind: 'building', spacing: 16, halfSize: [3.5, 6], height: [3, 7], fill: 0.75 }],
  'motel-strip': [{ kind: 'building', spacing: 22, halfSize: [6, 10], height: [6, 18], fill: 0.9 }],
  causeway: [{ kind: 'building', spacing: 40, halfSize: [5, 8], height: [4, 8], fill: 0.35 }],
  backroads: [
    { kind: 'building', spacing: 90, halfSize: [5, 8], height: [3, 6], fill: 0.5 },
    { kind: 'tree', spacing: 14, halfSize: [0.8, 1.2], height: [5, 9], fill: 0.45 },
  ],
};

/**
 * Where to go cold. Each is placed beside a road: a respray bay at the kerb (side: which kerb, +1 is
 * the right-hand side of the road's direction from `from` to `to`) or a wardrobe stash on the
 * pavement. `along` is the distance from the road's start.
 */
export const SERVICE_SITES: readonly { kind: 'respray' | 'wardrobe'; road: number; along: number; side: 1 | -1 }[] = [
  // Respray shops, one per District, mid-block (away from junctions).
  { kind: 'respray', road: 17, along: 300, side: 1 }, // Motel Strip: avenue x = -100, z = -185
  { kind: 'respray', road: 5, along: 620, side: 1 }, // Marina: lane x = -470, z = 135
  { kind: 'respray', road: 32, along: 150, side: 1 }, // Causeway: shore road, x = 410
  { kind: 'respray', road: 36, along: 140, side: 1 }, // Backroads: track x = 640, z = 140
  // Wardrobe stashes on the pavement.
  { kind: 'wardrobe', road: 19, along: 760, side: 1 }, // Motel Strip: avenue x = 140, z = 275
  { kind: 'wardrobe', road: 6, along: 230, side: 1 }, // Marina: lane x = -410, z = -255
  { kind: 'wardrobe', road: 33, along: 250, side: 1 }, // Causeway: islet road, z = -235
  { kind: 'wardrobe', road: 35, along: 380, side: 1 }, // Backroads: track x = 420, z = 380
];
