import type { District, Spawn, WorldLayout } from './layout';
import type { Vec2, Vec3 } from './math';
import { createPedestrian, edgeForPavement, type Pedestrian } from './pedestrians';
import { lanePoint, pavementPoint, type RoadEdge, type RoadGraph } from './road-graph';
import { randomInRange } from './rng';
import { chooseNextEdge, edgeForSpawn, type TrafficAgent } from './traffic';
import { VEHICLE_COLOURS, VEHICLE_TYPES, type VehicleColour, type VehicleType } from './vehicle-spec';

/** How many cars and people to keep around the Protagonist, by the District she is in. */
export const DENSITY: Record<District, { readonly traffic: number; readonly pedestrians: number }> = {
  marina: { traffic: 6, pedestrians: 14 },
  'motel-strip': { traffic: 12, pedestrians: 24 },
  causeway: { traffic: 5, pedestrians: 4 },
  backroads: { traffic: 2, pedestrians: 3 },
};

/** Traffic and pedestrians exist only near her, to keep each tick cheap: spawn in a ring, vanish far behind. */
export const TRAFFIC_RING = { spawnMin: 90, spawnMax: 200, despawn: 280 } as const;
export const PEDESTRIAN_RING = { spawnMin: 40, spawnMax: 160, despawn: 220 } as const;
const VEHICLE_CLEARANCE = 12;
const PACE = [1.1, 1.6] as const;

/** Explicit traffic and pedestrians, for tests; `ambient: false` turns off the automatic population. */
export interface PopulationOptions {
  readonly ambient?: boolean;
  readonly traffic?: readonly Spawn[];
  readonly pedestrians?: readonly Vec2[];
}

export interface TrafficSpawn {
  readonly spawn: Spawn;
  readonly agent: Omit<TrafficAgent, 'vehicleId'>;
  readonly type: VehicleType;
  readonly colour: VehicleColour;
}

const CIVILIAN_COLOURS = VEHICLE_COLOURS.filter((c) => c !== 'teal');
/** Traffic is mostly ordinary cars. */
const TRAFFIC_TYPES: readonly VehicleType[] = ['hatchback', 'hatchback', 'hatchback', 'van', 'muscle', 'scooter'];

function roll<T>(items: readonly T[], rngState: number): { value: T; rngState: number } {
  const r = randomInRange(rngState, 0, items.length);
  return { value: items[Math.min(items.length - 1, Math.floor(r.value))]!, rngState: r.state };
}

const distance2d = (a: { x: number; z: number }, b: { x: number; z: number }): number =>
  Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);

/** Set up a traffic car at an explicit spawn (tests). */
export function trafficAt(graph: RoadGraph, spawn: Spawn, rngState: number): { spawn: TrafficSpawn; rngState: number } | null {
  const edge = edgeForSpawn(graph, spawn);
  if (!edge) return null;
  const next = chooseNextEdge(graph, edge, rngState);
  return {
    spawn: {
      spawn,
      agent: {
        edgeId: edge.id,
        nextEdgeId: next.edgeId,
        waitingSince: null,
        cleared: false,
        checkpoint: { x: spawn.position.x, z: spawn.position.z, tick: 0 },
      },
      type: 'hatchback',
      colour: 'silver',
    },
    rngState: next.rngState,
  };
}

/** A pedestrian on the pavement nearest a point (tests). */
export function pedestrianAt(graph: RoadGraph, id: number, at: Vec2): Pedestrian | null {
  const edge = edgeForPavement(graph, at.x, at.z);
  if (!edge) return null;
  return createPedestrian(id, { x: at.x, y: 0, z: at.z }, edge, 1.4);
}

/** A random edge with its midpoint in the ring around `centre`, if the roll lands on one. */
function edgeInRing(graph: RoadGraph, centre: Vec3, min: number, max: number, rngState: number) {
  const pick = roll(graph.edges, rngState);
  const edge: RoadEdge = pick.value;
  const mid = lanePoint(edge, edge.length / 2);
  const d = distance2d(mid, centre);
  const usable = d >= min && d <= max && edge.length >= 30 && !graph.nodes[edge.to]!.deadEnd;
  return { edge: usable ? edge : null, rngState: pick.rngState };
}

/** Maybe spawn one traffic car this tick (one roll per tick keeps the cost flat). */
export function rollTrafficSpawn(
  graph: RoadGraph,
  centre: Vec3,
  occupied: readonly Vec3[],
  tick: number,
  rngState: number,
): { spawn: TrafficSpawn | null; rngState: number } {
  const found = edgeInRing(graph, centre, TRAFFIC_RING.spawnMin, TRAFFIC_RING.spawnMax, rngState);
  let rng = found.rngState;
  const s = randomInRange(rng, 10, Math.max(11, (found.edge?.length ?? 30) - 15));
  rng = s.state;
  const type = roll(TRAFFIC_TYPES, rng);
  const colour = roll(CIVILIAN_COLOURS, type.rngState);
  rng = colour.rngState;
  if (!found.edge) return { spawn: null, rngState: rng };
  const edge = found.edge;
  const at = lanePoint(edge, s.value);
  if (occupied.some((o) => distance2d(o, at) < VEHICLE_CLEARANCE)) return { spawn: null, rngState: rng };
  const next = chooseNextEdge(graph, edge, rng);
  return {
    spawn: {
      spawn: { position: at, heading: Math.atan2(edge.dir.x, edge.dir.z) },
      agent: { edgeId: edge.id, nextEdgeId: next.edgeId, waitingSince: null, cleared: false, checkpoint: { x: at.x, z: at.z, tick } },
      type: type.value,
      colour: colour.value,
    },
    rngState: next.rngState,
  };
}

/** Maybe spawn one pedestrian this tick. */
export function rollPedestrianSpawn(
  graph: RoadGraph,
  id: number,
  centre: Vec3,
  rngState: number,
): { pedestrian: Pedestrian | null; rngState: number } {
  const found = edgeInRing(graph, centre, PEDESTRIAN_RING.spawnMin, PEDESTRIAN_RING.spawnMax, rngState);
  // Keep clear of the junctions at either end: there the pavement line runs across the other road.
  const edge = found.edge;
  const from = edge ? graph.nodes[edge.from]!.radius + 4 : 0;
  const to = edge ? edge.length - graph.nodes[edge.to]!.radius - 4 : 1;
  const s = randomInRange(found.rngState, from, Math.max(from, to));
  const pace = randomInRange(s.state, PACE[0], PACE[1]);
  if (!edge || to <= from) return { pedestrian: null, rngState: pace.state };
  const at = pavementPoint(edge, s.value);
  return { pedestrian: createPedestrian(id, { x: at.x, y: 0, z: at.z }, edge, pace.value), rngState: pace.state };
}

export function hasRoads(layout: WorldLayout): boolean {
  return layout.roads.length > 0;
}

export function farFrom(centre: Vec3, position: Vec3, radius: number): boolean {
  return distance2d(centre, position) > radius;
}
