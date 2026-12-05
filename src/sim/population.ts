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
  /** Police units placed at the start, on patrol. */
  readonly police?: readonly Spawn[];
}

/** Police spawn and leave a little further out than traffic. */
export const POLICE_RING = { spawnMin: 110, spawnMax: 220, despawn: 320, quietDespawn: 80 } as const;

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

/**
 * A random point on a random edge, if it lands in the ring around `centre` (checked at the point
 * itself, not the edge's midpoint: long edges reach well beyond their middle).
 */
function pointInRing(
  graph: RoadGraph,
  centre: Vec3,
  min: number,
  max: number,
  rngState: number,
  margin: (edge: RoadEdge) => readonly [number, number],
): { edge: RoadEdge | null; along: number; rngState: number } {
  const pick = roll(graph.edges, rngState);
  const edge: RoadEdge = pick.value;
  const [from, to] = margin(edge);
  const along = randomInRange(pick.rngState, from, Math.max(from, to));
  const at = lanePoint(edge, along.value);
  const d = distance2d(at, centre);
  // Short dead-end stubs are excluded by the margins; long roads that end are fine to start on.
  const usable = to > from && d >= min && d <= max;
  return { edge: usable ? edge : null, along: along.value, rngState: along.state };
}

/** Maybe spawn one traffic car this tick (one roll per tick keeps the cost flat). */
export function rollTrafficSpawn(
  graph: RoadGraph,
  centre: Vec3,
  occupied: readonly Vec3[],
  tick: number,
  rngState: number,
  ring: { readonly spawnMin: number; readonly spawnMax: number } = TRAFFIC_RING,
): { spawn: TrafficSpawn | null; rngState: number } {
  const found = pointInRing(graph, centre, ring.spawnMin, ring.spawnMax, rngState, (e) => [10, e.length - 15]);
  let rng = found.rngState;
  const type = roll(TRAFFIC_TYPES, rng);
  const colour = roll(CIVILIAN_COLOURS, type.rngState);
  rng = colour.rngState;
  if (!found.edge) return { spawn: null, rngState: rng };
  const edge = found.edge;
  const at = lanePoint(edge, found.along);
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
  // Keep clear of the junctions at either end: there the pavement line runs across the other road.
  const found = pointInRing(graph, centre, PEDESTRIAN_RING.spawnMin, PEDESTRIAN_RING.spawnMax, rngState, (e) => [
    graph.nodes[e.from]!.radius + 4,
    e.length - graph.nodes[e.to]!.radius - 4,
  ]);
  const pace = randomInRange(found.rngState, PACE[0], PACE[1]);
  const edge = found.edge;
  if (!edge) return { pedestrian: null, rngState: pace.state };
  const at = pavementPoint(edge, found.along);
  return { pedestrian: createPedestrian(id, { x: at.x, y: 0, z: at.z }, edge, pace.value), rngState: pace.state };
}

export function hasRoads(layout: WorldLayout): boolean {
  return layout.roads.length > 0;
}

export function farFrom(centre: Vec3, position: Vec3, radius: number): boolean {
  return distance2d(centre, position) > radius;
}
