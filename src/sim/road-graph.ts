import type { Road } from './layout';

/** A point where roads meet or end. */
export interface RoadNode {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  /** Three or more ways to go: traffic stops here. */
  readonly junction: boolean;
  /** Only one way out: the end of a road. */
  readonly deadEnd: boolean;
  /** Half the widest road meeting here: the size of the junction box. */
  readonly radius: number;
}

/** One direction along a stretch of road between two nodes. */
export interface RoadEdge {
  readonly id: number;
  readonly from: number;
  readonly to: number;
  readonly road: Road;
  readonly start: { readonly x: number; readonly z: number };
  readonly length: number;
  /** Unit direction of travel. */
  readonly dir: { readonly x: number; readonly z: number };
}

export interface RoadGraph {
  readonly nodes: readonly RoadNode[];
  readonly edges: readonly RoadEdge[];
  /** Edge ids leaving each node, in id order. */
  readonly outgoing: ReadonlyMap<number, readonly number[]>;
}

const SNAP = 0.5;
const MIN_PIECE = 1;

const sqrt = (v: number): number => Math.sqrt(v);

/** Where (as a fraction along `a`) does segment b cross or touch segment a? */
function splitParameter(a: Road, b: Road): number | null {
  const ax = a.to.x - a.from.x;
  const az = a.to.z - a.from.z;
  const bx = b.to.x - b.from.x;
  const bz = b.to.z - b.from.z;
  const denominator = ax * bz - az * bx;
  if (Math.abs(denominator) < 1e-9) return null;
  const t = ((b.from.x - a.from.x) * bz - (b.from.z - a.from.z) * bx) / denominator;
  const u = ((b.from.x - a.from.x) * az - (b.from.z - a.from.z) * ax) / denominator;
  const lengthA = sqrt(ax * ax + az * az);
  const lengthB = sqrt(bx * bx + bz * bz);
  const tolA = SNAP / lengthA;
  const tolB = SNAP / lengthB;
  if (t < -tolA || t > 1 + tolA || u < -tolB || u > 1 + tolB) return null;
  return Math.min(1, Math.max(0, t));
}

const key = (x: number, z: number): string => `${Math.round(x / SNAP)},${Math.round(z / SNAP)}`;

/** The road network for traffic and pedestrians: nodes where roads meet, directed edges between them. */
export function buildRoadGraph(roads: readonly Road[]): RoadGraph {
  const nodeIds = new Map<string, number>();
  const points: { x: number; z: number; widths: number[] }[] = [];
  const nodeAt = (x: number, z: number, width: number): number => {
    const k = key(x, z);
    let id = nodeIds.get(k);
    if (id === undefined) {
      id = points.length;
      nodeIds.set(k, id);
      points.push({ x: Math.round(x / SNAP) * SNAP, z: Math.round(z / SNAP) * SNAP, widths: [] });
    }
    points[id]!.widths.push(width);
    return id;
  };

  const pieces: { a: number; b: number; road: Road }[] = [];
  roads.forEach((road, i) => {
    const cuts = new Set<number>([0, 1]);
    roads.forEach((other, j) => {
      if (i === j) return;
      const t = splitParameter(road, other);
      if (t !== null) cuts.add(t);
    });
    const sorted = [...cuts].sort((p, q) => p - q);
    const dx = road.to.x - road.from.x;
    const dz = road.to.z - road.from.z;
    const length = sqrt(dx * dx + dz * dz);
    for (let k = 0; k + 1 < sorted.length; k++) {
      const t0 = sorted[k]!;
      const t1 = sorted[k + 1]!;
      if ((t1 - t0) * length < MIN_PIECE) continue;
      const a = nodeAt(road.from.x + dx * t0, road.from.z + dz * t0, road.width);
      const b = nodeAt(road.from.x + dx * t1, road.from.z + dz * t1, road.width);
      if (a !== b) pieces.push({ a, b, road });
    }
  });

  const degree = points.map(() => new Set<number>());
  pieces.forEach(({ a, b }) => {
    degree[a]!.add(b);
    degree[b]!.add(a);
  });
  const nodes: RoadNode[] = points.map((p, id) => ({
    id,
    x: p.x,
    z: p.z,
    junction: degree[id]!.size >= 3,
    deadEnd: degree[id]!.size <= 1,
    radius: Math.max(...p.widths) / 2,
  }));

  const edges: RoadEdge[] = [];
  const outgoing = new Map<number, number[]>();
  const addEdge = (from: number, to: number, road: Road): void => {
    const f = nodes[from]!;
    const t = nodes[to]!;
    const dx = t.x - f.x;
    const dz = t.z - f.z;
    const length = sqrt(dx * dx + dz * dz);
    const id = edges.length;
    edges.push({ id, from, to, road, start: { x: f.x, z: f.z }, length, dir: { x: dx / length, z: dz / length } });
    outgoing.set(from, [...(outgoing.get(from) ?? []), id]);
  };
  pieces.forEach(({ a, b, road }) => {
    addEdge(a, b, road);
    addEdge(b, a, road);
  });
  return { nodes, edges, outgoing };
}

/** The driver's right for a direction of travel (y up, right-handed): facing +z, right is -x. */
export function rightOf(dir: { readonly x: number; readonly z: number }): { x: number; z: number } {
  return { x: -dir.z, z: dir.x };
}

/** Distance of a traffic lane's centre from the road's centre line. */
export function laneOffset(road: Road): number {
  // On narrow lanes (the Marina's 7 m) keep cars a little nearer the middle, clear of kerb parking.
  return road.width < 9 ? road.width / 4 - 0.25 : Math.min(road.width / 4, road.width / 2 - 1.3);
}

/** Parked cars sit half on the kerb, centred this far from the road's centre line, clear of the lane. */
export function kerbParkingOffset(road: Road): number {
  return road.width / 2 + 0.35;
}

/** Distance of the pavement from the road's centre line: beyond the kerb and the parked cars. */
export function pavementOffset(road: Road): number {
  return road.width / 2 + 1.6;
}

/** A point `along` metres down an edge, in its right-hand traffic lane. */
export function lanePoint(edge: RoadEdge, along: number): { x: number; z: number } {
  const r = rightOf(edge.dir);
  const o = laneOffset(edge.road);
  return { x: edge.start.x + edge.dir.x * along + r.x * o, z: edge.start.z + edge.dir.z * along + r.z * o };
}

/** A point `along` metres down an edge, on the pavement to the right of its direction. */
export function pavementPoint(edge: RoadEdge, along: number): { x: number; z: number } {
  const r = rightOf(edge.dir);
  const o = pavementOffset(edge.road);
  return { x: edge.start.x + edge.dir.x * along + r.x * o, z: edge.start.z + edge.dir.z * along + r.z * o };
}

const cache = new WeakMap<readonly Road[], RoadGraph>();

/** The road graph for a layout's roads, built once per roads array. */
export function roadGraphFor(roads: readonly Road[]): RoadGraph {
  let graph = cache.get(roads);
  if (!graph) {
    graph = buildRoadGraph(roads);
    cache.set(roads, graph);
  }
  return graph;
}
