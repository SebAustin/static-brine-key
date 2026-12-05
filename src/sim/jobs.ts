import type { Incident, JobCompletedIncident, JobFailedIncident } from './incident';
import { districtAt, type District, type WorldLayout } from './layout';
import type { Vec2 } from './math';
import type { ProtagonistState } from './protagonist';
import { nextRandom } from './rng';
import { lanePoint, pavementPoint, type RoadEdge, type RoadGraph } from './road-graph';
import type { VehicleState } from './vehicle';

/**
 * Jobs (see GLOSSARY.md): short criminal tasks offered at markers around Brine Key. This module
 * holds the framework every Job shares (offers, acceptance, outcome, payout and the clean-work
 * bonus) and the Getaway's own stages. Pure functions over immutable state, like the rest of the core.
 */
export type JobKind = 'getaway';

/** Where a Job is offered, where its crew waits and where it ends, and what it pays. */
export interface JobSite {
  readonly kind: JobKind;
  /** On the pavement: stop here (on foot or at the kerb) and press interact to accept. */
  readonly marker: Vec2;
  /** In a traffic lane: where the crew gets in. */
  readonly pickup: Vec2;
  /** In a traffic lane: where the Job ends. */
  readonly dropOff: Vec2;
  readonly payout: number;
}

export interface JobOffer extends JobSite {
  readonly id: number;
  readonly district: District | null;
}

export type GetawayStage = 'collect-crew' | 'shake-police';

export interface ActiveJob {
  readonly offer: JobOffer;
  readonly stage: GetawayStage;
  readonly startedAt: number;
  /** The vehicle the crew sits in, once they have got in. */
  readonly crewVehicleId: number | null;
  /** How long she has been waiting at the pickup, stopped, in a suitable car. */
  readonly boardingTicks: number;
  /** Reports Witnesses filed while the Job ran (the alarm's caller excluded). */
  readonly witnesses: number;
  readonly peakHeat: number;
}

export interface JobResult {
  readonly outcome: 'completed' | 'failed';
  readonly kind: JobKind;
  readonly tick: number;
  readonly payout: number;
  readonly bonus: number;
  readonly reason: JobFailedIncident['reason'] | null;
}

export interface JobState {
  readonly offers: readonly JobOffer[];
  readonly active: ActiveJob | null;
  readonly nextJobId: number;
  /** No new offers appear before this tick: the time cost of a Job, longer after a failure. */
  readonly restockAt: number;
  /** Sites fixed by the caller (as in tests), offered again after each Job; null for seeded offers. */
  readonly fixedSites: readonly JobSite[] | null;
  readonly lastResult: JobResult | null;
  /**
   * Jobs draw from their own random stream, seeded from the Night's seed, so offers never reshuffle
   * traffic, pedestrians or Witnesses (and adding Jobs left every existing seed's world unchanged).
   */
  readonly rngState: number;
}

/** What she should do next, for the HUD and the map. */
export type JobObjective =
  | { readonly kind: 'collect-crew'; readonly at: Vec2 }
  | { readonly kind: 'need-car'; readonly at: Vec2 }
  | { readonly kind: 'crew-boarding'; readonly at: Vec2; readonly progress: number }
  | { readonly kind: 'return-to-crew'; readonly at: Vec2 }
  | { readonly kind: 'lose-heat'; readonly at: Vec2 }
  | { readonly kind: 'reach-drop-off'; readonly at: Vec2 };

export interface JobView {
  readonly id: number;
  readonly kind: JobKind;
  readonly stage: GetawayStage;
  readonly payout: number;
  readonly crewVehicleId: number | null;
  readonly objective: JobObjective;
}

/** Offers on the map at once. */
const MAX_OFFERS = 3;
/** How close to a marker she must be to accept, and how slow. */
const MARKER_REACH = 6;
const MARKER_SPEED = 3;
/** How close to the pickup or drop-off, and how nearly stopped. */
const STOP_REACH = 6;
const STOP_SPEED = 1.5;
/** The crew take this long to pile in. */
const BOARDING_TICKS = 90;
/** Pickup and drop-off are at least this far apart, so there is a drive in between. */
const MIN_RUN = 350;
/** Wait before fresh offers after a Job ends: short after success, longer after a failure. */
const RESTOCK_AFTER_SUCCESS = 30 * 60;
const RESTOCK_AFTER_FAILURE = 60 * 60;
/** Clean work: at most this many Witnesses, and Heat never above this. Each earns a bonus share. */
const CLEAN_WITNESSES = 2;
const CLEAN_PEAK_HEAT = 40;
const BONUS_SHARE = 0.2;
/** Heat the alarm sets when the crew gets in, and the Heat added when the crew car is wrecked. */
export const ALARM_HEAT = 40;
export const WRECK_HEAT = 20;

const distance = (a: Vec2, b: Vec2): number => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);

function speedOf(vehicle: VehicleState): number {
  return Math.sqrt(vehicle.velocity.x ** 2 + vehicle.velocity.z ** 2);
}

function drivenVehicle(protagonist: ProtagonistState, vehicles: readonly VehicleState[]): VehicleState | null {
  if (protagonist.mode !== 'driving') return null;
  return vehicles.find((v) => v.id === protagonist.vehicleId) ?? null;
}

/** Edges good for a marker or a stop: real streets with room, not bridges. */
function usableEdges(graph: RoadGraph): RoadEdge[] {
  return graph.edges.filter((e) => e.road.surface !== 'bridge' && e.length >= 60);
}

function pickEdge(edges: readonly RoadEdge[], rngState: number): { edge: RoadEdge; along: number; rngState: number } {
  const a = nextRandom(rngState);
  const b = nextRandom(a.state);
  const edge = edges[Math.floor(a.value * edges.length)]!;
  return { edge, along: edge.length * (0.35 + 0.3 * b.value), rngState: b.state };
}

/** A seeded Getaway: a marker somewhere, a pickup, and a drop-off a good drive from the pickup. */
export function generateOffer(
  graph: RoadGraph,
  layout: WorldLayout,
  id: number,
  avoid: readonly Vec2[],
  rngState: number,
): { offer: JobOffer | null; rngState: number } {
  const edges = usableEdges(graph);
  if (edges.length === 0) return { offer: null, rngState };
  let rng = rngState;
  const clear = (p: Vec2) =>
    avoid.every((a) => distance(a, p) > 60) &&
    layout.services.every((s) => distance(s.position, p) > 25) &&
    // Clear of parked cars (pressing interact there must not mean taking one) and of the water.
    layout.parkingSpots.every((s) => distance(s.spawn.position, p) > 12) &&
    !layout.water.some((w) => p.x > w.minX - 2 && p.x < w.maxX + 2 && p.z > w.minZ - 2 && p.z < w.maxZ + 2);
  for (let attempt = 0; attempt < 24; attempt++) {
    const m = pickEdge(edges, rng);
    const p = pickEdge(edges, m.rngState);
    const d = pickEdge(edges, p.rngState);
    rng = d.rngState;
    const marker = pavementPoint(m.edge, m.along);
    const pickup = lanePoint(p.edge, p.along);
    const dropOff = lanePoint(d.edge, d.along);
    if (!clear(marker) || !clear(pickup) || !clear(dropOff) || distance(pickup, dropOff) < MIN_RUN) continue;
    const run = distance(marker, pickup) + distance(pickup, dropOff);
    const payout = Math.round((300 + run * 0.5) / 50) * 50;
    return {
      offer: { id, kind: 'getaway', marker, pickup, dropOff, payout, district: districtAt(layout, marker.x, marker.z) },
      rngState: rng,
    };
  }
  return { offer: null, rngState: rng };
}

function stockOffers(
  offers: readonly JobOffer[],
  nextJobId: number,
  graph: RoadGraph,
  layout: WorldLayout,
  rngState: number,
  /** Where she is: a new marker never appears on top of her. */
  near: Vec2 | null = null,
): { offers: JobOffer[]; nextJobId: number; rngState: number } {
  const stocked = [...offers];
  let id = nextJobId;
  let rng = rngState;
  while (stocked.length < MAX_OFFERS) {
    const avoid = [...stocked.flatMap((o) => [o.marker, o.pickup, o.dropOff]), ...(near ? [near] : [])];
    const made = generateOffer(graph, layout, id, avoid, rng);
    rng = made.rngState;
    if (!made.offer) break;
    stocked.push(made.offer);
    id++;
  }
  return { offers: stocked, nextJobId: id, rngState: rng };
}

function fixedOffers(sites: readonly JobSite[], firstId: number, layout: WorldLayout): JobOffer[] {
  return sites.map((s, i) => ({ ...s, id: firstId + i, district: districtAt(layout, s.marker.x, s.marker.z) }));
}

/** The Jobs on offer at the start of a Night: fixed sites if given, else seeded ones. */
export function createJobs(graph: RoadGraph, layout: WorldLayout, sites: readonly JobSite[] | undefined, rngState: number): JobState {
  const base = { active: null, restockAt: 0, lastResult: null };
  if (sites) {
    const offers = fixedOffers(sites, 0, layout);
    return { ...base, offers, nextJobId: offers.length, fixedSites: sites, rngState };
  }
  const stocked = stockOffers([], 0, graph, layout, rngState);
  return { ...base, offers: stocked.offers, nextJobId: stocked.nextJobId, fixedSites: null, rngState: stocked.rngState };
}

/** The offer she is at, if she is not already on a Job. */
export function offerAt(jobs: JobState, protagonist: ProtagonistState, vehicles: readonly VehicleState[]): JobOffer | null {
  if (jobs.active) return null;
  const car = drivenVehicle(protagonist, vehicles);
  if (car && speedOf(car) >= MARKER_SPEED) return null;
  return jobs.offers.find((o) => distance(o.marker, protagonist.position) <= MARKER_REACH) ?? null;
}

interface JobFacts {
  readonly tick: number;
  readonly layout: WorldLayout;
  readonly protagonist: ProtagonistState;
  readonly vehicles: readonly VehicleState[];
}

function facts(job: JobOffer, f: JobFacts) {
  const car = drivenVehicle(f.protagonist, f.vehicles);
  return {
    tick: f.tick,
    district: districtAt(f.layout, f.protagonist.position.x, f.protagonist.position.z),
    position: f.protagonist.position,
    outfit: f.protagonist.outfit,
    witnessCount: 0,
    jobId: job.id,
    jobKind: job.kind,
    vehicleType: car?.type ?? null,
    colour: car?.colour ?? null,
  };
}

/** Accept an offer: it leaves the map and becomes the active Job. */
export function acceptJob(jobs: JobState, offerId: number, f: JobFacts): { jobs: JobState; incidents: Incident[] } {
  const offer = jobs.offers.find((o) => o.id === offerId);
  if (!offer || jobs.active) return { jobs, incidents: [] };
  const active: ActiveJob = {
    offer,
    stage: 'collect-crew',
    startedAt: f.tick,
    crewVehicleId: null,
    boardingTicks: 0,
    witnesses: 0,
    peakHeat: 0,
  };
  return {
    jobs: { ...jobs, offers: jobs.offers.filter((o) => o.id !== offerId), active },
    incidents: [{ kind: 'job-started', ...facts(offer, f) }],
  };
}

export interface JobTick extends JobFacts {
  readonly graph: RoadGraph;
  readonly heat: number;
  readonly arrested: boolean;
  /** Reports filed by Witnesses this tick. */
  readonly newWitnesses: number;
}

export interface JobUpdate {
  readonly jobs: JobState;
  readonly incidents: readonly Incident[];
  /** Money earned this tick. */
  readonly earned: number;
  /** The crew just got in: raise the alarm at this spot, describing this vehicle. */
  readonly alarm: { readonly at: Vec2; readonly vehicle: VehicleState } | null;
  /** Extra Heat to add (the crew scattering from a wreck). */
  readonly heatPenalty: number;
}

function end(jobs: JobState, result: JobResult, delay: number): JobState {
  return { ...jobs, active: null, lastResult: result, restockAt: result.tick + delay };
}

function fail(jobs: JobState, active: ActiveJob, reason: JobFailedIncident['reason'], t: JobTick): JobUpdate {
  const incident: JobFailedIncident = { kind: 'job-failed', ...facts(active.offer, t), reason };
  const result: JobResult = { outcome: 'failed', kind: active.offer.kind, tick: t.tick, payout: 0, bonus: 0, reason };
  return {
    jobs: end(jobs, result, RESTOCK_AFTER_FAILURE),
    incidents: [incident],
    earned: 0,
    alarm: null,
    heatPenalty: reason === 'wrecked' ? WRECK_HEAT : 0,
  };
}

/** The clean-work bonus: a share of the payout for few Witnesses, and another for keeping Heat low. */
export function cleanBonus(payout: number, witnesses: number, peakHeat: number): number {
  const shares = (witnesses <= CLEAN_WITNESSES ? 1 : 0) + (peakHeat <= CLEAN_PEAK_HEAT ? 1 : 0);
  return Math.round(payout * BONUS_SHARE * shares);
}

function complete(jobs: JobState, active: ActiveJob, t: JobTick): JobUpdate {
  const { payout } = active.offer;
  const bonus = cleanBonus(payout, active.witnesses, active.peakHeat);
  const incident: JobCompletedIncident = {
    kind: 'job-completed',
    ...facts(active.offer, t),
    payout,
    bonus,
    witnesses: active.witnesses,
    peakHeat: active.peakHeat,
    seconds: Math.round((t.tick - active.startedAt) / 60),
  };
  const result: JobResult = { outcome: 'completed', kind: active.offer.kind, tick: t.tick, payout, bonus, reason: null };
  return { jobs: end(jobs, result, RESTOCK_AFTER_SUCCESS), incidents: [incident], earned: payout + bonus, alarm: null, heatPenalty: 0 };
}

const stoppedNear = (car: VehicleState | null, at: Vec2): boolean =>
  car !== null && speedOf(car) < STOP_SPEED && distance(car.position, at) <= STOP_REACH;

/** Advance the active Job (and restock offers when idle) after the tick's physics and law. */
export function updateJobs(jobs: JobState, t: JobTick): JobUpdate {
  const active = jobs.active;
  if (!active) {
    const idle = { jobs, incidents: [], earned: 0, alarm: null, heatPenalty: 0 };
    if (t.tick < jobs.restockAt) return idle;
    if (jobs.fixedSites) {
      // Fixed sites come back all together once none is left on offer.
      if (jobs.offers.length > 0) return idle;
      const offers = fixedOffers(jobs.fixedSites, jobs.nextJobId, t.layout);
      return { ...idle, jobs: { ...jobs, offers, nextJobId: jobs.nextJobId + offers.length } };
    }
    if (jobs.offers.length >= MAX_OFFERS) return idle;
    const stocked = stockOffers(jobs.offers, jobs.nextJobId, t.graph, t.layout, jobs.rngState, t.protagonist.position);
    return { ...idle, jobs: { ...jobs, offers: stocked.offers, nextJobId: stocked.nextJobId, rngState: stocked.rngState } };
  }

  const tracked: ActiveJob = { ...active, witnesses: active.witnesses + t.newWitnesses, peakHeat: Math.max(active.peakHeat, t.heat) };
  if (t.arrested) return fail(jobs, tracked, 'arrested', t);
  const crewCar = tracked.crewVehicleId === null ? undefined : t.vehicles.find((v) => v.id === tracked.crewVehicleId);
  if (tracked.crewVehicleId !== null && (!crewCar || crewCar.stalled)) return fail(jobs, tracked, 'wrecked', t);

  const car = drivenVehicle(t.protagonist, t.vehicles);
  if (tracked.stage === 'collect-crew') {
    const ready = car !== null && car.type !== 'scooter' && stoppedNear(car, tracked.offer.pickup);
    const boardingTicks = ready ? tracked.boardingTicks + 1 : 0;
    if (boardingTicks < BOARDING_TICKS || !car) {
      return { jobs: { ...jobs, active: { ...tracked, boardingTicks } }, incidents: [], earned: 0, alarm: null, heatPenalty: 0};
    }
    const boarded: ActiveJob = { ...tracked, stage: 'shake-police', crewVehicleId: car.id, boardingTicks: 0 };
    return {
      jobs: { ...jobs, active: boarded },
      incidents: [{ kind: 'crew-collected', ...facts(tracked.offer, t), witnessCount: 1 }],
      earned: 0,
      alarm: { at: tracked.offer.pickup, vehicle: car },
      heatPenalty: 0,
    };
  }

  const delivered = car !== null && car.id === tracked.crewVehicleId && stoppedNear(car, tracked.offer.dropOff) && t.heat <= 0;
  if (delivered) return complete(jobs, tracked, t);
  return { jobs: { ...jobs, active: tracked }, incidents: [], earned: 0, alarm: null, heatPenalty: 0};
}

/** The Night ended with a Job still running: it fails, so every start has an ending. */
export function abandonAtDawn(jobs: JobState, f: JobFacts): { jobs: JobState; incidents: Incident[] } {
  const active = jobs.active;
  if (!active) return { jobs, incidents: [] };
  const incident: JobFailedIncident = { kind: 'job-failed', ...facts(active.offer, f), reason: 'dawn' };
  const result: JobResult = { outcome: 'failed', kind: active.offer.kind, tick: f.tick, payout: 0, bonus: 0, reason: 'dawn' };
  return { jobs: end(jobs, result, RESTOCK_AFTER_FAILURE), incidents: [incident] };
}

/** What the HUD shows for the active Job. */
export function jobView(jobs: JobState, protagonist: ProtagonistState, vehicles: readonly VehicleState[], heat: number): JobView | null {
  const active = jobs.active;
  if (!active) return null;
  const { offer } = active;
  const car = drivenVehicle(protagonist, vehicles);
  const objective = ((): JobObjective => {
    if (active.stage === 'collect-crew') {
      const atPickup = distance(protagonist.position, offer.pickup) <= STOP_REACH * 2;
      if (atPickup && (!car || car.type === 'scooter')) return { kind: 'need-car', at: offer.pickup };
      if (active.boardingTicks > 0) return { kind: 'crew-boarding', at: offer.pickup, progress: active.boardingTicks / BOARDING_TICKS };
      return { kind: 'collect-crew', at: offer.pickup };
    }
    const crewCar = vehicles.find((v) => v.id === active.crewVehicleId);
    if (crewCar && car?.id !== crewCar.id) return { kind: 'return-to-crew', at: { x: crewCar.position.x, z: crewCar.position.z } };
    return heat > 0 ? { kind: 'lose-heat', at: offer.dropOff } : { kind: 'reach-drop-off', at: offer.dropOff };
  })();
  return { id: offer.id, kind: offer.kind, stage: active.stage, payout: offer.payout, crewVehicleId: active.crewVehicleId, objective };
}
