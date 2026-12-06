import type { JobKind } from './jobs';
import { districtAt, type District, type Obstacle, type Road, type WorldLayout } from './layout';

/**
 * Brine Key opens up over the first Nights: each one opens a District or a Job type (or both).
 * Closed Districts are barricaded where roads cross into them, and no traffic, police or Job goes there.
 */
export interface Unlocks {
  readonly districts: readonly District[];
  readonly jobs: readonly JobKind[];
}

const ORDER: readonly { readonly district: District; readonly job: JobKind | null }[] = [
  { district: 'motel-strip', job: 'getaway' },
  { district: 'marina', job: 'snatch' },
  { district: 'causeway', job: 'tail' },
  { district: 'backroads', job: null },
];

/** What is open on a given Night (from Night 4, and in Free Nights, everything). */
export function unlocksFor(night: number): Unlocks {
  const open = ORDER.slice(0, Math.max(1, Math.min(ORDER.length, night)));
  return { districts: open.map((o) => o.district), jobs: open.flatMap((o) => (o.job ? [o.job] : [])) };
}

/** Sample spacing when cutting roads at District boundaries, in metres. */
const STEP = 1;
/** Pieces of road shorter than this after cutting are dropped. */
const MIN_PIECE = 6;
/** Drivable road stops this far short of a barricade, so a car waiting there never noses into it. */
const STOP_SHORT = 6;

/** A barricade across a road (and its pavements) at a closed District's edge. */
function barrier(road: Road, at: { x: number; z: number }): Obstacle {
  const yaw = Math.atan2(road.to.x - road.from.x, road.to.z - road.from.z);
  return { kind: 'barrier', centre: { x: at.x, y: 0.6, z: at.z }, halfExtents: { x: road.width / 2 + 3, y: 0.6, z: 0.4 }, yaw };
}

/** Split a road into the pieces outside closed Districts, with a barricade where each piece meets one. */
function cutRoad(road: Road, closed: ReadonlySet<District>, layout: WorldLayout): { pieces: Road[]; barriers: Obstacle[] } {
  const dx = road.to.x - road.from.x;
  const dz = road.to.z - road.from.z;
  const length = Math.sqrt(dx * dx + dz * dz);
  const steps = Math.max(1, Math.ceil(length / STEP));
  const point = (i: number) => ({ x: road.from.x + (dx * i) / steps, z: road.from.z + (dz * i) / steps });
  const isClosed = (i: number) => {
    const p = point(i);
    const d = districtAt(layout, p.x, p.z);
    return d !== null && closed.has(d);
  };
  const pieces: Road[] = [];
  const barriers: Obstacle[] = [];
  let start: number | null = isClosed(0) ? null : 0;
  for (let i = 1; i <= steps; i++) {
    const shut = isClosed(i);
    if (start !== null && shut) {
      // Leaving open ground: the road ends short of a barricade here.
      const from = start === 0 ? 0 : start + STOP_SHORT;
      const to = i - 1 - STOP_SHORT;
      if (to > from) pieces.push({ ...road, from: point(from), to: point(to) });
      barriers.push(barrier(road, point(i)));
      start = null;
    } else if (start === null && !shut) {
      barriers.push(barrier(road, point(i - 1)));
      start = i;
    }
  }
  if (start !== null) {
    const from = start === 0 ? 0 : start + STOP_SHORT;
    if (from < steps) pieces.push({ ...road, from: point(from), to: point(steps) });
  }
  return { pieces: pieces.filter((p) => roadLength(p) >= MIN_PIECE), barriers };
}

function roadLength(road: Road): number {
  return Math.sqrt((road.to.x - road.from.x) ** 2 + (road.to.z - road.from.z) ** 2);
}

const cache = new WeakMap<WorldLayout, Map<string, WorldLayout>>();

/**
 * The layout for a Night: barricades across every road into a closed District, and the drivable
 * road network cut short at them. Cached, so the simulation and the renderer get the very same
 * object (and the road graph built from it is built once).
 */
export function nightLayout(layout: WorldLayout, unlocks: Unlocks): WorldLayout {
  // Already a Night's layout (e.g. the renderer's, handed back to the simulation): use it as it is.
  if (layout.closedDistricts !== undefined) return layout;
  const closed = new Set(layout.districts.map((d) => d.district).filter((d) => !unlocks.districts.includes(d)));
  if (closed.size === 0) return layout;
  const key = [...closed].sort().join(',');
  const known = cache.get(layout) ?? new Map<string, WorldLayout>();
  cache.set(layout, known);
  const hit = known.get(key);
  if (hit) return hit;
  const cut = layout.roads.map((road) => cutRoad(road, closed, layout));
  const made: WorldLayout = {
    ...layout,
    obstacles: [...layout.obstacles, ...cut.flatMap((c) => c.barriers)],
    drivableRoads: cut.flatMap((c) => c.pieces),
    closedDistricts: [...closed],
    spawnPoints: layout.spawnPoints.filter((s) => {
      const d = districtAt(layout, s.position.x, s.position.z);
      return d === null || !closed.has(d);
    }),
  };
  known.set(key, made);
  return made;
}
