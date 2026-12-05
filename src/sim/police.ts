import { NEUTRAL_INPUT, type PlayerInput } from './input';
import type { Vec2, Vec3 } from './math';
import { RAPIER } from './physics';
import { rightOf, type RoadEdge, type RoadGraph } from './road-graph';
import type { TrafficAgent } from './traffic';
import type { VehicleState } from './vehicle';
import { VEHICLE_SPECS } from './vehicle-spec';

/** Patrolling like traffic, searching the last place she was reported, or chasing her in sight. */
export type PoliceMode = 'patrol' | 'search' | 'pursue';

/** One police unit. Behaviour is classic deterministic game AI (ADR-0006). */
export interface PoliceAgent {
  readonly vehicleId: number;
  readonly mode: PoliceMode;
  /** Lane-following state used while patrolling and searching. */
  readonly lane: TrafficAgent;
  /** Which box-in position this unit takes around her: ahead, left, right or behind. */
  readonly slot: number;
  /** Driving straight at her (it can see her) rather than along the roads to her. */
  readonly direct: boolean;
}

export interface PoliceView {
  readonly vehicleId: number;
  readonly mode: PoliceMode;
}

/** How far police can see her, given a clear line of sight. */
export const POLICE_SIGHT = 70;
const EYE_HEIGHT = 1.2;
const SEE_THROUGH = RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC;
/** Within this distance pursuers stop chasing her tail and take box-in positions. */
const BOX_RANGE = 28;
/** Extra metres a U-turn counts as, so units prefer driving on when it is about as quick. */
const U_TURN_COST = 80;
/** Deceleration (m/s²) pursuers plan their arrival around. */
const PURSUIT_BRAKING = 6;
const SLOT_OFFSETS = [
  { ahead: 7, side: 0 },
  { ahead: 0, side: -4.2 },
  { ahead: 0, side: 4.2 },
  { ahead: -7, side: 0 },
] as const;
export const SLOT_COUNT = SLOT_OFFSETS.length;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Can this police car see a point? Buildings block the view; vehicles and people do not. */
export function policeCanSee(world: RAPIER.World, car: VehicleState, target: Vec3): boolean {
  const eye = { x: car.position.x, y: car.position.y + EYE_HEIGHT, z: car.position.z };
  const aim = { x: target.x, y: target.y + 0.8, z: target.z };
  const dx = aim.x - eye.x;
  const dy = aim.y - eye.y;
  const dz = aim.z - eye.z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d > POLICE_SIGHT) return false;
  if (d < 0.5) return true;
  const hit = world.castRay(new RAPIER.Ray(eye, { x: dx / d, y: dy / d, z: dz / d }), d, true, SEE_THROUGH);
  return hit === null || hit.timeOfImpact >= d - 0.05;
}

/**
 * Road distances to a target node, for routing police to a last known position (Dijkstra over the
 * road graph, walking edges backwards from the target). Deterministic: ties go to the lower id.
 */
export function distancesTo(graph: RoadGraph, targetNode: number): Float64Array {
  const dist = new Float64Array(graph.nodes.length).fill(Infinity);
  dist[targetNode] = 0;
  const incoming = new Map<number, RoadEdge[]>();
  graph.edges.forEach((e) => incoming.set(e.to, [...(incoming.get(e.to) ?? []), e]));
  const done = new Uint8Array(graph.nodes.length);
  for (let round = 0; round < graph.nodes.length; round++) {
    let best = -1;
    for (let i = 0; i < dist.length; i++) {
      if (!done[i] && dist[i]! < Infinity && (best < 0 || dist[i]! < dist[best]!)) best = i;
    }
    if (best < 0) break;
    done[best] = 1;
    (incoming.get(best) ?? []).forEach((e) => {
      const via = dist[best]! + e.length;
      if (via < dist[e.from]!) dist[e.from] = via;
    });
  }
  return dist;
}

/** The node nearest a point. */
export function nearestNode(graph: RoadGraph, at: Vec2): number {
  let best = 0;
  let bestD = Infinity;
  graph.nodes.forEach((n) => {
    const d = (n.x - at.x) ** 2 + (n.z - at.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = n.id;
    }
  });
  return best;
}

/** At the end of `edge`, take the way on that leads soonest to the target. */
export function routeToward(graph: RoadGraph, dist: Float64Array, edge: RoadEdge): number | null {
  const options = graph.outgoing.get(edge.to) ?? [];
  let best: number | null = null;
  let bestCost = Infinity;
  options.forEach((id) => {
    const e = graph.edges[id]!;
    // Police on a call may turn straight back at a junction, at a cost, when that is the way to her.
    const uTurn = e.to === edge.from && options.length > 1 ? U_TURN_COST : 0;
    const cost = e.length + dist[e.to]! + uTurn;
    if (cost < bestCost) {
      bestCost = cost;
      best = id;
    }
  });
  return best;
}

/**
 * Chase input for a pursuing unit: drive at where she will be, then take its box-in position around
 * her and hold it. Returns the same input a player would give.
 */
export function pursue(car: VehicleState, suspect: { position: Vec3; velocity: Vec3; heading: number }, slot: number): PlayerInput {
  const dx0 = suspect.position.x - car.position.x;
  const dz0 = suspect.position.z - car.position.z;
  const distance = Math.sqrt(dx0 * dx0 + dz0 * dz0);
  const lead = Math.min(1.2, distance / 25);
  let aimX = suspect.position.x + suspect.velocity.x * lead;
  let aimZ = suspect.position.z + suspect.velocity.z * lead;
  const suspectSpeed = Math.sqrt(suspect.velocity.x ** 2 + suspect.velocity.z ** 2);

  if (distance < BOX_RANGE) {
    const forward = { x: Math.sin(suspect.heading), z: Math.cos(suspect.heading) };
    const right = rightOf(forward);
    const offset = SLOT_OFFSETS[slot % SLOT_COUNT]!;
    aimX += forward.x * offset.ahead + right.x * offset.side;
    aimZ += forward.z * offset.ahead + right.z * offset.side;
  }

  const heading = Math.atan2(2 * (car.rotation.w * car.rotation.y + car.rotation.x * car.rotation.z), 1 - 2 * (car.rotation.y ** 2 + car.rotation.x ** 2));
  const wanted = Math.atan2(aimX - car.position.x, aimZ - car.position.z);
  const error = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
  const steer = clamp(-error * 2.5, -1, 1);
  // Arrive, don't orbit: approach at the speed it can still brake from by the aim point, plus her
  // own speed; slow right down when the aim point is off to the side, so it can turn onto it.
  const toAim = Math.sqrt((aimX - car.position.x) ** 2 + (aimZ - car.position.z) ** 2);
  const arrive = suspectSpeed + Math.sqrt(2 * PURSUIT_BRAKING * Math.max(0, toAim - 1.5));
  const turning = Math.abs(error) > 0.9 ? Math.max(4, 14 - Math.abs(error) * 6) : Infinity;
  const targetSpeed = clamp(Math.min(arrive, turning), 0, VEHICLE_SPECS[car.type].topSpeed);
  const speed = car.speed;
  if (targetSpeed < 0.3 && Math.abs(speed) < 1) return { ...NEUTRAL_INPUT, steer, handbrake: true };
  return {
    ...NEUTRAL_INPUT,
    steer,
    throttle: clamp((targetSpeed - speed) * 0.5, 0, 1),
    brake: speed > 0.6 ? clamp((speed - targetSpeed) * 0.4, 0, 1) : 0,
  };
}
