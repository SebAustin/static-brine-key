import type { Rect, Road } from '../layout';

/**
 * Math.hypot may differ between JavaScript engines in the last bits; sqrt is exactly specified.
 * These distances decide where buildings go, so they must be identical everywhere.
 */
function length(dx: number, dz: number): number {
  return Math.sqrt(dx * dx + dz * dz);
}

export function expand(rect: Rect, by: number): Rect {
  return { minX: rect.minX - by, maxX: rect.maxX + by, minZ: rect.minZ - by, maxZ: rect.maxZ + by };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

function pointToSegment(px: number, pz: number, road: Road): number {
  const dx = road.to.x - road.from.x;
  const dz = road.to.z - road.from.z;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - road.from.x) * dx + (pz - road.from.z) * dz) / lengthSq));
  return length(px - (road.from.x + t * dx), pz - (road.from.z + t * dz));
}

function pointToRect(px: number, pz: number, r: Rect): number {
  const dx = Math.max(r.minX - px, 0, px - r.maxX);
  const dz = Math.max(r.minZ - pz, 0, pz - r.maxZ);
  return length(dx, dz);
}

/** Liang–Barsky: does the road's centre line pass through the rectangle? */
function segmentHitsRect(road: Road, r: Rect): boolean {
  const dx = road.to.x - road.from.x;
  const dz = road.to.z - road.from.z;
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    return t0 <= t1;
  };
  return (
    clip(-dx, road.from.x - r.minX) &&
    clip(dx, r.maxX - road.from.x) &&
    clip(-dz, road.from.z - r.minZ) &&
    clip(dz, r.maxZ - road.from.z)
  );
}

/**
 * Exact distance between a road's centre line and a rectangle. For two convex shapes that do not
 * overlap, the closest points always involve a vertex of one shape, so corners and endpoints suffice.
 */
export function roadToRectDistance(road: Road, r: Rect): number {
  if (segmentHitsRect(road, r)) return 0;
  const corners: readonly [number, number][] = [
    [r.minX, r.minZ],
    [r.maxX, r.minZ],
    [r.minX, r.maxZ],
    [r.maxX, r.maxZ],
  ];
  return Math.min(
    pointToRect(road.from.x, road.from.z, r),
    pointToRect(road.to.x, road.to.z, r),
    ...corners.map(([x, z]) => pointToSegment(x, z, road)),
  );
}

/** Split [start, end] into the pieces left after removing the `cuts` intervals. */
export function subtractIntervals(
  start: number,
  end: number,
  cuts: readonly (readonly [number, number])[],
): [number, number][] {
  const sorted = [...cuts].sort((a, b) => a[0] - b[0]);
  const pieces: [number, number][] = [];
  let cursor = start;
  sorted.forEach(([from, to]) => {
    if (to <= cursor || from >= end) return;
    if (from > cursor) pieces.push([cursor, from]);
    cursor = Math.max(cursor, to);
  });
  if (cursor < end) pieces.push([cursor, end]);
  return pieces;
}
