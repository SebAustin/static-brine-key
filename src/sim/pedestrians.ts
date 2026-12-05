import type { Vec3 } from './math';
import { pavementPoint, rightOf, type RoadEdge, type RoadGraph } from './road-graph';
import { randomInRange } from './rng';
import type { VehicleState } from './vehicle';

/** A person walking Brine Key's pavements. Pure agent: no physics body. Potential Witnesses (ticket 06). */
export interface Pedestrian {
  readonly id: number;
  readonly position: Vec3;
  readonly heading: number;
  /** The road edge whose right-hand pavement they are walking. */
  readonly edgeId: number;
  /** Metres per second at a normal walk. */
  readonly pace: number;
  /** Ticks left of running away from danger; 0 when calm. */
  readonly fleeTicks: number;
  readonly fleeDirection: { readonly x: number; readonly z: number };
}

export interface PedestrianView {
  readonly id: number;
  readonly position: Vec3;
  readonly heading: number;
  readonly fleeing: boolean;
}

export function viewOf(p: Pedestrian): PedestrianView {
  return { id: p.id, position: p.position, heading: p.heading, fleeing: p.fleeTicks > 0 };
}

const FLEE_SPEED = 4.5;
const FLEE_TICKS = 75;
/** How far from the road's centre line a fleeing pedestrian may go before buildings get in the way. */
const FLEE_MARGIN = 2.4;
const DANGER_SPEED = 6;
const DANGER_AHEAD = 28;
const DANGER_SIDE = 6;

/** The nearest edge whose right-hand pavement passes close to (x, z). */
export function edgeForPavement(graph: RoadGraph, x: number, z: number): RoadEdge | null {
  let best: { edge: RoadEdge; distance: number } | null = null;
  for (const edge of graph.edges) {
    const px = x - edge.start.x;
    const pz = z - edge.start.z;
    const s = Math.max(0, Math.min(edge.length, px * edge.dir.x + pz * edge.dir.z));
    const at = pavementPoint(edge, s);
    const distance = Math.sqrt((at.x - x) ** 2 + (at.z - z) ** 2);
    if (!best || distance < best.distance) best = { edge, distance };
  }
  return best?.edge ?? null;
}

export function createPedestrian(id: number, position: Vec3, edge: RoadEdge, pace: number): Pedestrian {
  return {
    id,
    position,
    heading: Math.atan2(edge.dir.x, edge.dir.z),
    edgeId: edge.id,
    pace,
    fleeTicks: 0,
    fleeDirection: { x: 0, z: 0 },
  };
}

/** A fast vehicle bearing down on them: which way to run (away from its path), or null if safe. */
function threat(p: Pedestrian, vehicles: readonly VehicleState[]): { x: number; z: number } | null {
  for (const v of vehicles) {
    const vx = v.velocity.x;
    const vz = v.velocity.z;
    const speed = Math.sqrt(vx * vx + vz * vz);
    if (speed < DANGER_SPEED) continue;
    const dir = { x: vx / speed, z: vz / speed };
    const qx = p.position.x - v.position.x;
    const qz = p.position.z - v.position.z;
    const ahead = qx * dir.x + qz * dir.z;
    if (ahead < -2 || ahead > DANGER_AHEAD) continue;
    const side = rightOf(dir);
    const lateral = qx * side.x + qz * side.z;
    if (Math.abs(lateral) > DANGER_SIDE) continue;
    const away = lateral >= 0 ? 1 : -1;
    return { x: side.x * away, z: side.z * away };
  }
  return null;
}

function nextEdge(graph: RoadGraph, edge: RoadEdge, rngState: number): { edge: RoadEdge; rngState: number } {
  const options = graph.outgoing.get(edge.to) ?? [];
  const forward = options.filter((id) => graph.edges[id]!.to !== edge.from);
  const pool = forward.length > 0 ? forward : options;
  const roll = randomInRange(rngState, 0, pool.length);
  const id = pool[Math.min(pool.length - 1, Math.floor(roll.value))];
  return { edge: id === undefined ? edge : graph.edges[id]!, rngState: roll.state };
}

/** Keep a point within `max` metres of an edge's centre line (fleeing stops at the buildings). */
function clampToStreet(edge: RoadEdge, x: number, z: number): { x: number; z: number } {
  const right = rightOf(edge.dir);
  const px = x - edge.start.x;
  const pz = z - edge.start.z;
  const lateral = px * right.x + pz * right.z;
  const max = edge.road.width / 2 + FLEE_MARGIN;
  if (Math.abs(lateral) <= max) return { x, z };
  const excess = lateral - Math.sign(lateral) * max;
  return { x: x - right.x * excess, z: z - right.z * excess };
}

/** One tick for one pedestrian: walk the pavement, turning at corners, or flee a speeding vehicle. */
export function stepPedestrian(
  p: Pedestrian,
  graph: RoadGraph,
  vehicles: readonly VehicleState[],
  dt: number,
  rngState: number,
): { pedestrian: Pedestrian; rngState: number } {
  const danger = threat(p, vehicles);
  const fleeing = danger ?? (p.fleeTicks > 0 ? p.fleeDirection : null);
  let edge = graph.edges[p.edgeId]!;

  if (fleeing) {
    // Running can carry them round a corner: follow whichever street they are now beside, and stay
    // between its kerb and its building line (never into buildings, never further into the road).
    const street = edgeForPavement(graph, p.position.x, p.position.z) ?? edge;
    const moved = clampToStreet(street, p.position.x + fleeing.x * FLEE_SPEED * dt, p.position.z + fleeing.z * FLEE_SPEED * dt);
    return {
      pedestrian: {
        ...p,
        edgeId: street.id,
        position: { x: moved.x, y: p.position.y, z: moved.z },
        heading: Math.atan2(fleeing.x, fleeing.z),
        fleeTicks: danger ? FLEE_TICKS : p.fleeTicks - 1,
        fleeDirection: fleeing,
      },
      rngState,
    };
  }

  let rng = rngState;
  const s = (p.position.x - edge.start.x) * edge.dir.x + (p.position.z - edge.start.z) * edge.dir.z;
  if (s >= edge.length - 0.5) {
    const next = nextEdge(graph, edge, rng);
    edge = next.edge;
    rng = next.rngState;
  }
  const here = (p.position.x - edge.start.x) * edge.dir.x + (p.position.z - edge.start.z) * edge.dir.z;
  const target = pavementPoint(edge, Math.min(edge.length, Math.max(0, here) + 2));
  const dx = target.x - p.position.x;
  const dz = target.z - p.position.z;
  const distance = Math.sqrt(dx * dx + dz * dz);
  const step = Math.min(distance, p.pace * dt);
  const moved = distance > 1e-6 ? { x: p.position.x + (dx / distance) * step, z: p.position.z + (dz / distance) * step } : p.position;
  return {
    pedestrian: {
      ...p,
      edgeId: edge.id,
      position: { x: moved.x, y: p.position.y, z: moved.z },
      heading: distance > 1e-6 ? Math.atan2(dx, dz) : p.heading,
    },
    rngState: rng,
  };
}
