import { TAIL_IN_VIEW, TAIL_SET_OFF, tailRoute, updateJobs, type JobState, type JobTick, type JobUpdate } from './jobs';
import { headingOf, type Vec2, type Vec3 } from './math';
import { lanePoint, type RoadEdge, type RoadGraph } from './road-graph';
import { edgeForSpawn } from './traffic';
import type { VehicleColour, VehicleType } from './vehicle-spec';

/**
 * The Job module's one step per tick, and its say over the Job car (see GLOSSARY.md). The World
 * lends it a read-only view, runs `stepJobs` once at the end of every tick, and applies what comes
 * back: money, Heat, an alarm, a Job car to place, a Job car to set off. Everything a Job decides
 * lives here or in jobs.ts; the World only carries it out.
 */

/** What the World lends the Jobs each tick: this tick's facts, and two questions only it can answer. */
export interface JobWorld extends Omit<JobTick, 'tail'> {
  /** The id the World will give the next vehicle it adds. */
  readonly nextVehicleId: number;
  /** Whether the driver of `vehicleId` can see `at` clearly (nothing in the way). */
  canSee(vehicleId: number, at: Vec3): boolean;
  /** Road distance from every node to `node`, for routing (the World caches these). */
  distancesTo(node: number): Float64Array;
}

/** The roads, for routing a Job car. */
export type JobRoads = Pick<JobWorld, 'graph' | 'distancesTo'>;

/** A Job car to add to the World: parked, nobody at the wheel. */
export interface JobCarPlacement {
  readonly id: number;
  readonly type: VehicleType;
  readonly colour: VehicleColour;
  readonly position: Vec2;
  readonly heading: number;
}

/** A parked Job car that becomes traffic now, on this edge, turning onto `nextEdgeId`. */
export interface JobCarSetOff {
  readonly vehicleId: number;
  readonly edgeId: number;
  readonly nextEdgeId: number | null;
}

export interface JobStep extends JobUpdate {
  readonly place: JobCarPlacement | null;
  readonly setOff: JobCarSetOff | null;
}

/** A Snatch's car is parked once she is this far from its kerb spot. */
export const SNATCH_CLEARANCE = 4;
/** A Tail's car is parked once she is this far from its start, so it never appears under her nose. */
export const TAIL_START_CLEARANCE = 25;
/** No other vehicle may be within this of a Job car's spot when it is parked. */
export const SPOT_CLEARANCE = 6;
/** Approaching faster than this from in front, she holds a Tail's car back (it would drive into her). */
export const TAIL_SET_OFF_SPEED = 6;

const near = (p: Vec2, q: Vec2, r: number): boolean => (p.x - q.x) ** 2 + (p.z - q.z) ** 2 < r * r;

/** Move the Jobs on one tick, then decide what happens to the Job car. */
export function stepJobs(jobs: JobState, world: JobWorld): JobStep {
  const update = updateJobs(jobs, { ...world, tail: tailSight(jobs, world) });
  const place = placement(update.jobs, world);
  if (place) return { ...update, jobs: withActive(update.jobs, { vehicleId: place.id }), place, setOff: null };
  const setOff = setOffFor(update.jobs, world);
  return { ...update, jobs: setOff ? withActive(update.jobs, { setOff: true }) : update.jobs, place: null, setOff };
}

/** Whether the World's upkeep must leave this vehicle alone: the active Job hangs on it. */
export function protects(jobs: JobState, vehicleId: number): boolean {
  return jobs.active?.vehicleId != null && jobs.active.vehicleId === vehicleId;
}

/** Whether this vehicle is a Job car that keeps to a route of its own (a Tail's): steer it with jobCarNextEdge. */
export function followsRoute(jobs: JobState, vehicleId: number): boolean {
  return jobs.active?.offer.kind === 'tail' && protects(jobs, vehicleId);
}

/** The way on from `edge` for a Job car that follows its own route, or null at a dead end. */
export function jobCarNextEdge(jobs: JobState, roads: JobRoads, edge: RoadEdge): number | null {
  const destination = tailDestination(roads.graph, jobs);
  return destination ? tailRoute(roads.graph, destination, roads.distancesTo(destination.from), edge) : null;
}

function withActive(jobs: JobState, change: { vehicleId?: number; setOff?: boolean }): JobState {
  return jobs.active ? { ...jobs, active: { ...jobs.active, ...change } } : jobs;
}

/** A Snatch's or Tail's car waiting to be parked, once its spot is clear of her and of other cars. */
function placement(jobs: JobState, world: JobWorld): JobCarPlacement | null {
  const active = jobs.active;
  if (!active || active.vehicleId !== null || active.offer.kind === 'getaway') return null;
  const { target } = active.offer;
  const clearance = active.offer.kind === 'tail' ? TAIL_START_CLEARANCE : SNATCH_CLEARANCE;
  if (near(world.protagonist.position, target.position, clearance)) return null;
  if (world.vehicles.some((v) => near(v.position, target.position, SPOT_CLEARANCE))) return null;
  return { id: world.nextVehicleId, type: target.type, colour: target.colour, position: target.position, heading: target.heading };
}

/** A parked Tail's car moves off once she is near, but never into her: she must be behind it or slow. */
function setOffFor(jobs: JobState, world: JobWorld): JobCarSetOff | null {
  const active = jobs.active;
  if (active?.offer.kind !== 'tail' || active.setOff || active.vehicleId === null) return null;
  const car = world.vehicles.find((v) => v.id === active.vehicleId);
  // Only a parked, empty car sets off: if she has taken it, it is hers.
  if (!car || car.driver !== null) return null;
  const her = world.protagonist.position;
  if (!near(her, car.position, TAIL_SET_OFF)) return null;
  const heading = headingOf(car.rotation);
  const behind = (her.x - car.position.x) * Math.sin(heading) + (her.z - car.position.z) * Math.cos(heading) < 0;
  const herCarId = world.protagonist.mode === 'driving' ? world.protagonist.vehicleId : null;
  const herCar = world.vehicles.find((v) => v.id === herCarId);
  if (!behind && Math.abs(herCar?.speed ?? 0) >= TAIL_SET_OFF_SPEED) return null;
  const edge = edgeForSpawn(world.graph, { position: car.position, heading });
  if (!edge) return null;
  return { vehicleId: car.id, edgeId: edge.id, nextEdgeId: jobCarNextEdge(jobs, world, edge) };
}

/** How far she is from the active Tail's car, and whether its driver can see her clearly. */
function tailSight(jobs: JobState, world: JobWorld): JobTick['tail'] {
  const active = jobs.active;
  if (active?.offer.kind !== 'tail' || active.vehicleId === null) return null;
  const car = world.vehicles.find((v) => v.id === active.vehicleId);
  if (!car) return null;
  const her = world.protagonist.position;
  const distance = Math.hypot(car.position.x - her.x, car.position.z - her.z);
  return { distance, inView: distance < TAIL_IN_VIEW && world.canSee(car.id, her) };
}

/** The destination edge of the active Tail: the edge whose lane runs through its drop-off point. */
function tailDestination(graph: RoadGraph, jobs: JobState): RoadEdge | null {
  const offer = jobs.active?.offer;
  if (offer?.kind !== 'tail') return null;
  let best: { edge: RoadEdge; d: number } | null = null;
  graph.edges.forEach((edge) => {
    const along = Math.max(0, Math.min(edge.length, (offer.dropOff.x - edge.start.x) * edge.dir.x + (offer.dropOff.z - edge.start.z) * edge.dir.z));
    const p = lanePoint(edge, along);
    const d = (p.x - offer.dropOff.x) ** 2 + (p.z - offer.dropOff.z) ** 2;
    if (!best || d < best.d) best = { edge, d };
  });
  return best === null ? null : (best as { edge: RoadEdge }).edge;
}
