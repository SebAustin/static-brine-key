import { NEUTRAL_INPUT, type PlayerInput } from './input';
import type { District, Spawn } from './layout';
import { headingOf, type Vec3 } from './math';
import { laneOffset, lanePoint, rightOf, type RoadEdge, type RoadGraph } from './road-graph';
import { randomInRange } from './rng';
import type { VehicleState } from './vehicle';
import { VEHICLE_SPECS } from './vehicle-spec';

/** One AI driver following the road network. Behaviour is classic deterministic game AI (ADR-0006). */
export interface TrafficAgent {
  readonly vehicleId: number;
  readonly edgeId: number;
  /** Where it will turn at the end of this edge, or null at a dead end. */
  readonly nextEdgeId: number | null;
  /** Tick it came to a stop at the junction ahead, or null if not waiting. */
  readonly waitingSince: number | null;
  /** Has it been given the right of way through the junction ahead? */
  readonly cleared: boolean;
  /** Where it was when its progress was last checked (watchdog against gridlock). */
  readonly checkpoint: { readonly x: number; readonly z: number; readonly tick: number };
}

/** Speed limits in m/s: a lazy Marina, a busy Strip, a fast Causeway, cautious Backroads. */
export const SPEED_LIMITS: Record<District, number> = {
  marina: 9,
  'motel-strip': 12,
  causeway: 17,
  backroads: 10,
};
const DEFAULT_LIMIT = 12;
const STOP_WAIT_TICKS = 30;
const BRAKING = 4;
const MIN_TURN_SPEED = 4.5;
const SLOWING_DISTANCE = 30;
const LOOK_AHEAD = 45;
const SAFE_GAP = 3;

interface Obstacle {
  readonly id: number;
  readonly position: Vec3;
  readonly speed: number;
  readonly halfWidth: number;
  readonly halfLength: number;
}

export interface TrafficContext {
  readonly graph: RoadGraph;
  readonly tick: number;
  readonly limit: number;
  /** Everything a driver should not hit: vehicles, and Rosa on foot. */
  readonly obstacles: readonly Obstacle[];
  readonly agents: readonly TrafficAgent[];
  readonly vehicles: ReadonlyMap<number, VehicleState>;
  /** Police on a call: no stopping at junctions. */
  readonly siren?: boolean;
  /** Choose the way on from an edge's end (police heading somewhere). Default: a random turn. */
  readonly routeNext?: (edge: RoadEdge) => number | null;
}

export function obstacleFor(vehicle: VehicleState): Obstacle {
  const h = VEHICLE_SPECS[vehicle.type].halfExtents;
  return { id: vehicle.id, position: vehicle.position, speed: vehicle.speed, halfWidth: h.x, halfLength: h.z };
}

export function speedLimit(district: District | null): number {
  return district ? SPEED_LIMITS[district] : DEFAULT_LIMIT;
}

/** Progress watchdog: a car that covers less than this in the window is stuck. */
export const PROGRESS_WINDOW_TICKS = 20 * 60;
export const PROGRESS_MIN_DISTANCE = 12;

/** True when the car has made too little progress since its checkpoint. */
export function isStuck(agent: TrafficAgent, car: VehicleState, tick: number): boolean {
  if (tick - agent.checkpoint.tick < PROGRESS_WINDOW_TICKS) return false;
  const dx = car.position.x - agent.checkpoint.x;
  const dz = car.position.z - agent.checkpoint.z;
  return dx * dx + dz * dz < PROGRESS_MIN_DISTANCE * PROGRESS_MIN_DISTANCE;
}

/** Pick the way on from the end of `edge`: never straight back, avoiding dead ends where possible. */
export function chooseNextEdge(graph: RoadGraph, edge: RoadEdge, rngState: number): { edgeId: number | null; rngState: number } {
  const options = (graph.outgoing.get(edge.to) ?? []).filter((id) => graph.edges[id]!.to !== edge.from);
  const throughRoutes = options.filter((id) => !graph.nodes[graph.edges[id]!.to]!.deadEnd);
  const pool = throughRoutes.length > 0 ? throughRoutes : options;
  if (pool.length === 0) {
    // A dead end (a road's end, or a barricade on a Night when a District is closed): turn back.
    const back = (graph.outgoing.get(edge.to) ?? []).find((id) => graph.edges[id]!.to === edge.from);
    return { edgeId: back ?? null, rngState };
  }
  const roll = randomInRange(rngState, 0, pool.length);
  return { edgeId: pool[Math.min(pool.length - 1, Math.floor(roll.value))]!, rngState: roll.state };
}

/** The edge a car at `spawn` is driving along: the nearest whose direction matches its heading. */
export function edgeForSpawn(graph: RoadGraph, spawn: Spawn): RoadEdge | null {
  const facing = { x: Math.sin(spawn.heading), z: Math.cos(spawn.heading) };
  let best: { edge: RoadEdge; distance: number } | null = null;
  graph.edges.forEach((edge) => {
    if (edge.dir.x * facing.x + edge.dir.z * facing.z < 0.7) return;
    const px = spawn.position.x - edge.start.x;
    const pz = spawn.position.z - edge.start.z;
    const along = Math.max(0, Math.min(edge.length, px * edge.dir.x + pz * edge.dir.z));
    const dx = px - edge.dir.x * along;
    const dz = pz - edge.dir.z * along;
    const distance = Math.sqrt(dx * dx + dz * dz);
    if (!best || distance < best.distance) best = { edge, distance };
  });
  return (best as { edge: RoadEdge } | null)?.edge ?? null;
}

const along = (edge: RoadEdge, p: Vec3): number => (p.x - edge.start.x) * edge.dir.x + (p.z - edge.start.z) * edge.dir.z;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The nearest thing in this car's path, as a gap in metres (Infinity if clear). */
function gapAhead(car: VehicleState, heading: number, context: TrafficContext): number {
  const fwd = { x: Math.sin(heading), z: Math.cos(heading) };
  const right = rightOf(fwd);
  const mine = VEHICLE_SPECS[car.type].halfExtents;
  let gap = Infinity;
  context.obstacles.forEach((o) => {
    if (o.id === car.id) return;
    const qx = o.position.x - car.position.x;
    const qz = o.position.z - car.position.z;
    const ahead = qx * fwd.x + qz * fwd.z;
    if (ahead <= 0 || ahead > LOOK_AHEAD) return;
    const lateral = Math.abs(qx * right.x + qz * right.z);
    if (lateral >= mine.x + o.halfWidth + 0.1) return;
    gap = Math.min(gap, ahead - mine.z - o.halfLength);
  });
  return gap;
}

/** Is the junction box at `nodeId` free for this agent to drive into? First come, first served. */
function junctionClear(agent: TrafficAgent, nodeId: number, context: TrafficContext): boolean {
  const node = context.graph.nodes[nodeId]!;
  const box = node.radius + 4;
  const busy = context.obstacles.some((o) => {
    if (o.id === agent.vehicleId || Math.abs(o.speed) < 0.8) return false;
    const dx = o.position.x - node.x;
    const dz = o.position.z - node.z;
    return dx * dx + dz * dz < box * box;
  });
  if (busy) return false;
  // A car already given the right of way here holds the junction until it is through, even while it
  // is still pulling away too slowly to count as moving. Without this, two cars went at once.
  const claimed = context.agents.some((other) => {
    if (other.vehicleId === agent.vehicleId || !other.cleared) return false;
    if (context.graph.edges[other.edgeId]!.to !== nodeId) return false;
    const car = context.vehicles.get(other.vehicleId);
    if (!car) return false;
    const dx = car.position.x - node.x;
    const dz = car.position.z - node.z;
    return dx * dx + dz * dz < (box + 10) * (box + 10);
  });
  if (claimed) return false;
  // Another car waiting here longer (or as long, with a lower id) goes first.
  return !context.agents.some((other) => {
    if (other.vehicleId === agent.vehicleId || other.waitingSince === null) return false;
    if (context.graph.edges[other.edgeId]!.to !== nodeId) return false;
    const mine = agent.waitingSince ?? Infinity;
    return other.waitingSince < mine || (other.waitingSince === mine && other.vehicleId < agent.vehicleId);
  });
}

/**
 * One tick of driving for an AI car: follow the right-hand lane, slow for turns, stop at junctions
 * until clear, keep a safe gap to anything ahead. Returns the same input a player would give.
 */
export function driveTraffic(
  agent: TrafficAgent,
  car: VehicleState,
  context: TrafficContext,
  rngState: number,
): { input: PlayerInput; agent: TrafficAgent; rngState: number } {
  const { graph } = context;
  let current = agent;
  let rng = rngState;
  let edge = graph.edges[current.edgeId]!;

  // Reached the end of this edge: move on to the next one and choose the turn after it. A turning
  // car joins the next lane before the node itself (lanes are offset), so it switches as soon as it
  // is within the next road's lane offset of the end. Waiting for the exact end made cars circle.
  const switchAt = current.nextEdgeId === null ? 0.5 : laneOffset(graph.edges[current.nextEdgeId]!.road) + 1.5;
  if (along(edge, car.position) >= edge.length - switchAt && current.nextEdgeId !== null) {
    edge = graph.edges[current.nextEdgeId]!;
    let nextEdgeId: number | null;
    if (context.routeNext) {
      nextEdgeId = context.routeNext(edge);
    } else {
      const next = chooseNextEdge(graph, edge, rng);
      rng = next.rngState;
      nextEdgeId = next.edgeId;
    }
    current = { ...current, edgeId: edge.id, nextEdgeId, waitingSince: null, cleared: Boolean(context.siren) };
  }
  const next = current.nextEdgeId === null ? null : graph.edges[current.nextEdgeId]!;
  const s = along(edge, car.position);
  const remaining = edge.length - s;
  const speed = car.speed;
  const heading = headingOf(car.rotation);

  // Steering: pure pursuit of a point down the lane, carrying round into the next edge.
  const lookAhead = 5 + 0.45 * Math.abs(speed);
  const target =
    s + lookAhead <= edge.length || !next
      ? lanePoint(edge, Math.min(edge.length, s + lookAhead))
      : lanePoint(next, Math.min(next.length, s + lookAhead - edge.length));
  const wanted = Math.atan2(target.x - car.position.x, target.z - car.position.z);
  const error = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
  const steer = clamp(-error * 2.5, -1, 1);

  // Target speed: the limit, less for a turn ahead, zero at a stop line or behind something.
  let targetSpeed = context.limit;
  if (next && remaining < SLOWING_DISTANCE) {
    const sharpness = (1 - (edge.dir.x * next.dir.x + edge.dir.z * next.dir.z)) / 2;
    targetSpeed = Math.min(targetSpeed, MIN_TURN_SPEED + (context.limit - MIN_TURN_SPEED) * (1 - sharpness * 1.6));
  }
  // Still turning onto this edge: cap speed by how far the car points away from its lane, so a car
  // that has just switched edges mid-turn does not power out of the corner and swing wide.
  const misalignment = 1 - (Math.sin(heading) * edge.dir.x + Math.cos(heading) * edge.dir.z);
  if (misalignment > 0.02) {
    targetSpeed = Math.min(targetSpeed, MIN_TURN_SPEED + (context.limit - MIN_TURN_SPEED) * Math.max(0, 1 - misalignment * 4));
  }
  const node = graph.nodes[edge.to]!;
  if ((node.junction && !current.cleared && !context.siren) || !next) {
    const toStopLine = remaining - (next ? node.radius + 3 : 4);
    targetSpeed = Math.min(targetSpeed, Math.sqrt(Math.max(0, 2 * BRAKING * (toStopLine - 0.5))));
    if (next && toStopLine < 3 && Math.abs(speed) < 0.5) {
      const waitingSince = current.waitingSince ?? context.tick;
      current = { ...current, waitingSince };
      if (context.tick - waitingSince >= STOP_WAIT_TICKS && junctionClear(current, node.id, context)) {
        current = { ...current, cleared: true, waitingSince: null };
      }
    }
  }
  const gap = gapAhead(car, heading, context);
  targetSpeed = Math.min(targetSpeed, Math.max(0, (gap - SAFE_GAP) * 0.9));
  targetSpeed = Math.max(0, targetSpeed);

  // Speed control. Braking at a standstill would reverse, so a stopped car holds the handbrake instead.
  const holding = targetSpeed < 0.3 && Math.abs(speed) < 1;
  const input: PlayerInput = holding
    ? { ...NEUTRAL_INPUT, steer, handbrake: true }
    : {
        ...NEUTRAL_INPUT,
        steer,
        throttle: clamp((targetSpeed - speed) * 0.5, 0, 1),
        brake: speed > 0.6 ? clamp((speed - targetSpeed) * 0.4, 0, 1) : 0,
      };
  return { input, agent: current, rngState: rng };
}
