import type { StreetLevel } from './facade-shader';
import { districtAt, type District, type Obstacle, type Rect, type Road, type WorldLayout } from '../sim';

/**
 * What dresses each District, decided as plain data so it can be tested without a renderer.
 *
 * Every prop sits on a building (on its roof, its walls, its corner), overhangs the pavement well
 * above head height, or floats on the water clear of the bridges: props have no colliders, so
 * nothing may stand where a car could drive through it.
 *
 * - Marina: pastel clapboard houses with pitched roofs, striped awnings, chimneys; boats moored in
 *   the harbour; a lighthouse.
 * - Motel Strip: tall blocks in hot colours, roof cornices, rooftop air units, neon signs on every
 *   other roof; a giant motel sign.
 * - Causeway: grey-blue warehouses with water tanks and air units; boats on the lagoon; the KBRN
 *   radio mast.
 * - Backroads: red barns with pitched roofs and silos among the pines; a wind pump in the swamp.
 */
export type PropKind =
  | 'cornice'
  | 'ridge'
  | 'awning'
  | 'chimney'
  | 'air-unit'
  | 'tank'
  | 'tank-roof'
  | 'silo'
  | 'silo-cap'
  | 'neon'
  | 'hull'
  | 'boat-cabin'
  /** A balcony's floor and its rail. */
  | 'slab'
  | 'rail'
  /** A stair or lift house on a flat roof. */
  | 'roof-house';

export interface Prop {
  readonly kind: PropKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Size along x, y, z before the yaw. */
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly yaw: number;
  readonly colour: string;
}

export interface DistrictStyle {
  /** Wall colours, picked per building. */
  readonly walls: readonly string[];
  /** Roof trim, ridge or cornice colour. */
  readonly roof: string;
  /** Window grid spacing in metres (across, up) and the window's share of each cell. */
  readonly windows: { readonly across: number; readonly up: number; readonly width: number; readonly height: number };
  /** Lit window colour at night. */
  readonly windowGlow: string;
  /** What the buildings have at street level. */
  readonly street: StreetLevel;
  readonly land: string;
}

export const DISTRICT_STYLES: Readonly<Record<District, DistrictStyle>> = {
  marina: {
    walls: ['#d9c7b3', '#9fb8b5', '#e3ded0', '#d8b98f', '#b9c7a6', '#a9bccb'],
    roof: '#4a5560',
    windows: { across: 2.6, up: 3, width: 0.45, height: 0.5 },
    windowGlow: '#ffd59e',
    street: { kind: 'shops', height: 2.7, bay: 3.2 },
    land: '#535a4a',
  },
  'motel-strip': {
    walls: ['#d98f8a', '#e6c3b0', '#8fb7b3', '#e2c56e', '#c9825a', '#b7a6c9', '#e9e2d0'],
    roof: '#3a3d45',
    windows: { across: 3.2, up: 3.4, width: 0.55, height: 0.45 },
    windowGlow: '#ffe8a3',
    street: { kind: 'shops', height: 3.4, bay: 3.8 },
    land: '#5a554b',
  },
  causeway: {
    walls: ['#8d99ae', '#b0a18f', '#6d7b8d', '#c2b280'],
    roof: '#4a4e57',
    windows: { across: 5, up: 4.5, width: 0.6, height: 0.25 },
    windowGlow: '#d9f2df',
    street: { kind: 'loading', height: 4.5, bay: 6 },
    land: '#51564a',
  },
  backroads: {
    walls: ['#8f4a34', '#7d5a42', '#c2b39a', '#9c6b4f'],
    roof: '#5a3a2e',
    windows: { across: 4, up: 4, width: 0.35, height: 0.45 },
    windowGlow: '#ffc46b',
    street: { kind: 'barn', height: 4, bay: 5 },
    land: '#555a3f',
  },
};

/** Neon sign colours, Motel Strip. */
const NEON = ['#ff3f8e', '#2ef2ff', '#b14dff', '#ffe74c', '#39ff88'];
const AWNING = ['#e63946', '#f1faee', '#2a9d8f', '#ffb703'];
const HULLS = ['#f1faee', '#e63946', '#1d3557', '#ffb703', '#2a9d8f'];

/** A small deterministic hash (0..1) of two numbers, so each building is always dressed the same. */
export function hash01(a: number, b: number): number {
  let h = Math.imul(Math.round(a * 10) | 0, 0x27d4eb2d) ^ Math.imul(Math.round(b * 10) | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 0x1_0000_0000;
}

const pickBy = <T,>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;

/** A building's wall colour in its District. */
export function wallColour(district: District, building: Obstacle): string {
  // A different salt from the props' hash, so wall colour doesn't decide which props a building gets.
  return pickBy(DISTRICT_STYLES[district].walls, hash01(building.centre.x + 0.37, building.centre.z - 0.71));
}

/** The props on one building, by its District's style. */
export function buildingProps(district: District, b: Obstacle): Prop[] {
  // Props are laid out along the world axes: a turned building would get them on open ground.
  if (b.yaw !== 0) return [];
  const { x, z } = b.centre;
  const hx = b.halfExtents.x;
  const hz = b.halfExtents.z;
  const top = b.centre.y + b.halfExtents.y;
  const r = hash01(x, z);
  const r2 = hash01(z, x);
  const style = DISTRICT_STYLES[district];
  const props: Prop[] = [];
  const add = (kind: PropKind, px: number, py: number, pz: number, sx: number, sy: number, sz: number, colour: string, yaw = 0) =>
    props.push({ kind, x: px, y: py, z: pz, sx, sy, sz, yaw, colour });
  // The longer side faces the street more often: awnings and signs go on it.
  const alongX = hx >= hz;
  // A pitched roof's ridge runs along the building's long side (the prism's ridge is along its z).
  const ridge = (height: number, overhang: number) =>
    alongX
      ? add('ridge', x, top, z, hz * 2 + overhang, height, hx * 2 + overhang, style.roof, Math.PI / 2)
      : add('ridge', x, top, z, hx * 2 + overhang, height, hz * 2 + overhang, style.roof);

  /**
   * Balconies along a long face: a floor and a rail at each upper storey.
   * `span` is the share of the face they run along; they hang above head height, clear of the street.
   */
  const balconies = (side: number, span: number, depth: number) => {
    const { height: ground } = style.street;
    const storey = style.windows.up;
    for (let level = 1; ground + level * storey < top - 1.2; level++) {
      const floor = ground + level * storey;
      if (floor - 0.08 <= OVERHANG_CLEARANCE) continue;
      const length = (alongX ? hx : hz) * 2 * span;
      const out = (alongX ? hz : hx) + depth / 2;
      const place = (kind: PropKind, y: number, thick: number, tall: number, off: number, colour: string) =>
        alongX ? add(kind, x, y, z + side * (out + off), length, tall, thick, colour) : add(kind, x + side * (out + off), y, z, thick, tall, length, colour);
      place('slab', floor, depth, 0.16, 0, '#cfc8ba');
      place('rail', floor + 0.55, 0.07, 0.95, depth / 2 - 0.04, '#2f333b');
    }
  };
  const tall = top > style.street.height + style.windows.up * 1.6;

  switch (district) {
    case 'marina': {
      // A pitched roof running along the house, a chimney, and a striped awning over the door.
      ridge(Math.min(hx, hz) * 0.8, 0.3);
      if (r > 0.4) add('chimney', x + hx * 0.5, top + Math.min(hx, hz) * 0.6, z - hz * 0.3, 0.6, 1.4, 0.6, '#b5452f');
      const side = r2 > 0.5 ? 1 : -1;
      if (alongX) add('awning', x, OVERHANG_CLEARANCE + 0.2, z + side * (hz + 0.7), Math.min(hx * 1.6, 6), 0.18, 1.4, pickBy(AWNING, r2));
      else add('awning', x + side * (hx + 0.7), OVERHANG_CLEARANCE + 0.2, z, 1.4, 0.18, Math.min(hz * 1.6, 6), pickBy(AWNING, r2));
      break;
    }
    case 'motel-strip': {
      add('cornice', x, top, z, hx * 2 + 0.5, 0.45, hz * 2 + 0.5, style.roof);
      add('air-unit', x - hx * 0.4, top + 0.6, z + hz * 0.3, 1.8, 1.2, 1.4, '#b8bec6');
      if (r > 0.5) add('air-unit', x + hx * 0.3, top + 0.6, z - hz * 0.4, 1.4, 1, 1.4, '#9aa1aa');
      // Every other roof carries a neon sign along its street face; some walls get a vertical blade.
      if (r > 0.45) {
        const signHeight = 1.6 + r2 * 1.6;
        if (alongX) add('neon', x, top + 0.25 + signHeight / 2, z + hz * 0.9, hx * 1.4, signHeight, 0.3, pickBy(NEON, r2));
        else add('neon', x + hx * 0.9, top + 0.25 + signHeight / 2, z, 0.3, signHeight, hz * 1.4, pickBy(NEON, r2));
      }
      if (r2 > 0.6 && top > 8) add('neon', x + hx + 0.2, top * 0.6, z + hz * 0.6, 0.25, top * 0.45, 1.1, pickBy(NEON, r));
      // Motels: a walkway with a rail along every upper floor, on one long face or both.
      if (tall && r2 < 0.7) {
        balconies(1, 0.96, 1.2);
        if (r > 0.6) balconies(-1, 0.96, 1.2);
      }
      // A stair house on the bigger roofs.
      if (Math.min(hx, hz) > 4 && r2 > 0.3) add('roof-house', x + hx * 0.35, top + 1.2, z + hz * 0.25, 2.6, 2.4, 2.6, '#8f8a82');
      break;
    }
    case 'causeway': {
      add('cornice', x, top, z, hx * 2 + 0.2, 0.3, hz * 2 + 0.2, style.roof);
      if (r > 0.35) {
        const radius = Math.min(hx, hz) * 0.32;
        add('tank', x + hx * 0.4, top + 1.8, z - hz * 0.4, radius * 2, 3.2, radius * 2, '#7a6a58');
        add('tank-roof', x + hx * 0.4, top + 3.9, z - hz * 0.4, radius * 2.3, 1.1, radius * 2.3, '#4a4e57');
      }
      add('air-unit', x - hx * 0.4, top + 0.5, z + hz * 0.4, 1.6, 1, 1.6, '#b8bec6');
      if (Math.min(hx, hz) > 5 && r2 > 0.4) add('roof-house', x - hx * 0.3, top + 1.4, z - hz * 0.3, 3.4, 2.8, 3, '#6f757d');
      break;
    }
    case 'backroads': {
      // A barn: a steep pitched roof and a silo tucked into one corner.
      ridge(Math.min(hx, hz) * 1.1, 0.4);
      if (r > 0.3) {
        const radius = Math.min(hx, hz) * 0.38;
        const sx = x - hx + radius;
        const sz = z + hz - radius;
        const height = top * 1.9;
        add('silo', sx, height / 2, sz, radius * 2, height, radius * 2, '#c9d1d9');
        add('silo-cap', sx, height + radius * 0.5, sz, radius * 2, radius, radius * 2, '#8d99ae');
      }
      break;
    }
  }
  return props;
}

/** How far the point (x, z) is from the centre line of `road`. */
export function distanceToRoad(x: number, z: number, road: Road): number {
  const dx = road.to.x - road.from.x;
  const dz = road.to.z - road.from.z;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((x - road.from.x) * dx + (z - road.from.z) * dz) / lengthSq));
  return Math.hypot(x - (road.from.x + dx * t), z - (road.from.z + dz * t));
}

/** Boats keep this far (beyond half its width) from any road: the bridge crosses the lagoon. */
export const BOAT_ROAD_CLEARANCE = 12;
/** Anything that overhangs open ground (awnings, wall signs) keeps its underside above this. */
export const OVERHANG_CLEARANCE = 2.5;

/** Boats moored around the edge of the harbour basin and the lagoon (not the swamp ponds). */
export function boats(water: readonly Rect[], roads: readonly Road[] = []): Prop[] {
  const props: Prop[] = [];
  water
    .filter((w) => (w.maxX - w.minX) * (w.maxZ - w.minZ) > 20_000)
    .forEach((w) => {
      for (let z = w.minZ + 14; z < w.maxZ - 14; z += 22) {
        [w.minX + 7, w.maxX - 7].forEach((x, side) => {
          const r = hash01(x, z);
          if (r < 0.45) return;
          if (roads.some((road) => distanceToRoad(x, z, road) < road.width / 2 + BOAT_ROAD_CLEARANCE)) return;
          const length = 7 + r * 5;
          const colour = pickBy(HULLS, hash01(z, x));
          props.push({ kind: 'hull', x, y: 0.1, z, sx: 2.6, sy: 1.2, sz: length, yaw: side * Math.PI, colour });
          props.push({ kind: 'boat-cabin', x, y: 1.2, z: z + (side ? 1 : -1), sx: 1.8, sy: 1.2, sz: length * 0.35, yaw: 0, colour: '#f1faee' });
        });
      }
    });
  return props;
}

/** Every building's props, and the boats. */
export function districtProps(layout: WorldLayout): Prop[] {
  const buildings = layout.obstacles.filter((o) => o.kind === 'building');
  return [
    ...buildings.flatMap((b) => {
      const district = districtAt(layout, b.centre.x, b.centre.z);
      return district ? buildingProps(district, b) : [];
    }),
    ...boats(layout.water, layout.roads),
  ];
}

export type HeroKind = 'lighthouse' | 'motel-sign' | 'radio-mast' | 'wind-pump';

export interface HeroSite {
  readonly kind: HeroKind;
  readonly district: District;
  readonly x: number;
  /** Ground (or roof) height the prop stands on. */
  readonly y: number;
  readonly z: number;
}

const HERO_ON_ROOF: Readonly<Partial<Record<District, HeroKind>>> = { 'motel-strip': 'motel-sign', causeway: 'radio-mast' };

/**
 * Where each District's hero prop stands: the two rooftop ones on the District's tallest building,
 * the lighthouse at the harbour mouth and the wind pump in a swamp pond (both on the water).
 */
export function heroSites(layout: WorldLayout): HeroSite[] {
  const sites: HeroSite[] = [];
  (Object.entries(HERO_ON_ROOF) as [District, HeroKind][]).forEach(([district, kind]) => {
    const tallest = layout.obstacles
      .filter((o) => o.kind === 'building' && districtAt(layout, o.centre.x, o.centre.z) === district)
      .reduce<Obstacle | null>((best, o) => (!best || o.halfExtents.y > best.halfExtents.y ? o : best), null);
    if (tallest) sites.push({ kind, district, x: tallest.centre.x, y: tallest.centre.y + tallest.halfExtents.y, z: tallest.centre.z });
  });
  const inWater = (district: District, kind: HeroKind, pickPond: (ponds: Rect[]) => Rect | undefined, at: (w: Rect) => [number, number]) => {
    const ponds = layout.water.filter((w) => districtAt(layout, (w.minX + w.maxX) / 2, (w.minZ + w.maxZ) / 2) === district);
    const pond = pickPond(ponds);
    if (!pond) return;
    const [x, z] = at(pond);
    sites.push({ kind, district, x, y: 0, z });
  };
  // The lighthouse at the harbour basin's far (west, -x) side, toward its north end.
  inWater('marina', 'lighthouse', (ponds) => ponds[0], (w) => [w.minX + 18, w.maxZ - 30]);
  // The wind pump in the middle of the first swamp pond.
  inWater('backroads', 'wind-pump', (ponds) => ponds[0], (w) => [(w.minX + w.maxX) / 2, (w.minZ + w.maxZ) / 2]);
  return sites;
}

export interface Marking {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly length: number;
}

const DASH = 3;
const DASH_GAP = 6;
/** No dashes this close to a road's ends, where it meets a junction. */
const JUNCTION_CLEAR = 9;

/** Dashed centre lines down the asphalt and the bridge (wide roads only; lanes and dirt have none). */
export function roadMarkings(roads: readonly Road[]): Marking[] {
  return roads
    .filter((road) => road.surface !== 'dirt' && road.width >= 10)
    .flatMap((road) => {
      const dx = road.to.x - road.from.x;
      const dz = road.to.z - road.from.z;
      const length = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const marks: Marking[] = [];
      for (let along = JUNCTION_CLEAR; along + DASH <= length - JUNCTION_CLEAR; along += DASH + DASH_GAP) {
        const t = (along + DASH / 2) / length;
        marks.push({ x: road.from.x + dx * t, z: road.from.z + dz * t, yaw, length: DASH });
      }
      return marks;
    });
}
