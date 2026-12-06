import type { Incident, JobCompletedIncident, JobFailedIncident } from './incident';
import { districtAt, type District, type WorldLayout } from './layout';
import type { Vec2 } from './math';
import type { ProtagonistState } from './protagonist';
import { nextRandom } from './rng';
import { distancesTo } from './police';
import { kerbParkingOffset, lanePoint, pavementPoint, rightOf, type RoadEdge, type RoadGraph } from './road-graph';
import type { VehicleState } from './vehicle';
import { VEHICLE_COLOURS, type VehicleColour, type VehicleType } from './vehicle-spec';

/**
 * Jobs (see GLOSSARY.md): short criminal tasks offered at markers around Brine Key. This module
 * holds the framework every Job shares (offers, acceptance, outcome, payout and the clean-work
 * bonus) and each Job's own stages. Pure functions over immutable state, like the rest of the core.
 *
 * - Getaway: pick up a crew (which sets off an alarm), shake the police, reach the drop-off cold.
 * - Snatch: take a marked parked car, ideally unseen, and deliver it to the drop-off cold.
 * - Tail: follow a car on its seeded route to its destination without being spotted or losing it.
 */
export type JobKind = 'getaway' | 'snatch' | 'tail';

interface SiteBase {
  /** On the pavement: stop here (on foot or at the kerb) and press interact to accept. */
  readonly marker: Vec2;
  /** In a traffic lane: where the Job ends. */
  readonly dropOff: Vec2;
  readonly payout: number;
}

export interface GetawaySite extends SiteBase {
  readonly kind: 'getaway';
  /** In a traffic lane: where the crew gets in. */
  readonly pickup: Vec2;
}

/** The marked car a Snatch is after: where it is parked, and what it looks like. */
export interface SnatchTarget {
  readonly position: Vec2;
  readonly heading: number;
  readonly type: VehicleType;
  readonly colour: VehicleColour;
}

export interface SnatchSite extends SiteBase {
  readonly kind: 'snatch';
  /** Parked at a kerb; it appears when she accepts the Job. */
  readonly target: SnatchTarget;
}

/** A Tail: the car to follow starts at `target` and drives to `dropOff`, which she never sees. */
export interface TailSite extends SiteBase {
  readonly kind: 'tail';
  /** Where the car to follow sets off (in a lane), and what it looks like. */
  readonly target: SnatchTarget;
}

/** Where a Job is offered, what it involves, where it ends, and what it pays. */
export type JobSite = GetawaySite | SnatchSite | TailSite;

export type JobOffer = JobSite & {
  readonly id: number;
  readonly district: District | null;
};

export type GetawayStage = 'collect-crew' | 'shake-police';
export type SnatchStage = 'take-target' | 'deliver';
export type TailStage = 'tail';
export type JobStage = GetawayStage | SnatchStage | TailStage;

export interface ActiveJob {
  readonly offer: JobOffer;
  readonly stage: JobStage;
  readonly startedAt: number;
  /** The vehicle the Job hangs on: the crew's car once they are in, or the Snatch's marked car. */
  readonly vehicleId: number | null;
  /** Snatch: Witnesses who saw her take the marked car (null until it is taken). */
  readonly takeWitnesses: number | null;
  /** Tail: how suspicious the driver is, 0..1 (1 = spotted), its peak, and how long she has been too far behind. */
  readonly suspicion: number;
  readonly peakSuspicion: number;
  readonly lostTicks: number;
  /** Tail: the car waits, parked, until she comes within `TAIL_SET_OFF`; only then does the tail begin. */
  readonly setOff: boolean;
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
  /** The Job types open tonight. */
  readonly kinds: readonly JobKind[];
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
  | { readonly kind: 'take-target'; readonly at: Vec2; readonly type: VehicleType; readonly colour: VehicleColour }
  | { readonly kind: 'return-to-target'; readonly at: Vec2 }
  | {
      readonly kind: 'tail';
      readonly at: Vec2;
      readonly type: VehicleType;
      readonly colour: VehicleColour;
      /** 0..1: at 1 the driver has spotted her. */
      readonly suspicion: number;
      /** 0..1 once she has fallen too far behind: at 1 the car is lost. */
      readonly losing: number;
      /** False while the car still waits for her to come near. */
      readonly moving: boolean;
    }
  | { readonly kind: 'lose-heat'; readonly at: Vec2 }
  | { readonly kind: 'reach-drop-off'; readonly at: Vec2 };

export interface JobView {
  readonly id: number;
  readonly kind: JobKind;
  readonly stage: JobStage;
  readonly payout: number;
  /** The crew's car, or the Snatch's marked car (null before either exists). */
  readonly vehicleId: number | null;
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
/** A Snatch pays this much less per Witness to the take (a car on the police radio is worth less), down to the floor. */
const WITNESSED_CUT = 0.15;
const WITNESSED_FLOOR = 0.5;
/** Tail: too close raises suspicion fast; within view distance and in clear sight, slowly; else it fades. */
export const TAIL_TOO_CLOSE = 15;
export const TAIL_IN_VIEW = 30;
const SUSPICION_CLOSE_RATE = 0.3;
const SUSPICION_VIEW_RATE = 0.05;
const SUSPICION_FADE_RATE = 0.06;
/** Further than this behind, the car is being lost; for this long, it is gone. */
export const TAIL_LOST_DISTANCE = 100;
/** The car moves off once she is this close, so she never starts the Tail already losing it. */
export const TAIL_SET_OFF = 70;
/** A Tail's marker is within sight of the car's start: just up the street. */
const TAIL_MARKER_RANGE = 60;
const TAIL_MARKER_BEHIND = 45;
const TAIL_LOST_TICKS = 20 * 60;
/** The followed car has arrived this close to its destination. */
const TAIL_ARRIVED = 12;
/** A clean Tail never let suspicion reach this. */
const CLEAN_SUSPICION = 0.5;
/** Cars worth snatching. */
const SNATCH_TYPES: readonly VehicleType[] = ['muscle', 'hatchback', 'van'];
/** Heat the alarm sets when the crew gets in, and the Heat added when the Job's car is wrecked. */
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

/** A spot at the kerb on the right of an edge, facing along it: where a marked car is parked. */
function kerbSpot(edge: RoadEdge, along: number): { position: Vec2; heading: number } {
  const r = rightOf(edge.dir);
  const o = kerbParkingOffset(edge.road);
  return {
    position: { x: edge.start.x + edge.dir.x * along + r.x * o, z: edge.start.z + edge.dir.z * along + r.z * o },
    heading: Math.atan2(edge.dir.x, edge.dir.z),
  };
}

const roundPay = (amount: number): number => Math.round(amount / 50) * 50;

/**
 * A seeded Job: a marker somewhere, then (Getaway) a crew pickup or (Snatch) a marked car at a kerb,
 * and a drop-off a good drive from where the work starts.
 */
export function generateOffer(
  graph: RoadGraph,
  layout: WorldLayout,
  id: number,
  avoid: readonly Vec2[],
  rngState: number,
  kinds: readonly JobKind[] = ['getaway', 'snatch', 'tail'],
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
    const kindRoll = nextRandom(rng);
    const look = nextRandom(kindRoll.state);
    const paint = nextRandom(look.state);
    const m = pickEdge(edges, paint.state);
    const w = pickEdge(edges, m.rngState);
    const d = pickEdge(edges, w.rngState);
    rng = d.rngState;
    const dropOff = lanePoint(d.edge, d.along);
    if (kinds.length === 0) return { offer: null, rngState: rng };
    const kind: JobKind = kinds[Math.min(kinds.length - 1, Math.floor(kindRoll.value * kinds.length))]!;
    // A Tail's marker is on the same street, a little behind where the car waits.
    const marker =
      kind === 'tail'
        ? pavementPoint(w.edge, w.along >= TAIL_MARKER_BEHIND + 5 ? w.along - TAIL_MARKER_BEHIND : w.along + TAIL_MARKER_BEHIND)
        : pavementPoint(m.edge, m.along);
    const work = kind === 'snatch' ? kerbSpot(w.edge, w.along).position : lanePoint(w.edge, w.along);
    if (!clear(marker) || !clear(work) || !clear(dropOff) || distance(work, dropOff) < MIN_RUN || distance(marker, work) < 40) continue;
    const run = distance(marker, work) + distance(work, dropOff);
    const base = { id, marker, dropOff, district: districtAt(layout, marker.x, marker.z) };
    if (kind === 'getaway') return { offer: { ...base, kind, pickup: work, payout: roundPay(300 + run * 0.5) }, rngState: rng };
    const type = SNATCH_TYPES[Math.floor(look.value * SNATCH_TYPES.length)]!;
    // Never teal: that is Rosa's own car.
    const colours = VEHICLE_COLOURS.filter((c) => c !== 'teal');
    const colour = colours[Math.floor(paint.value * colours.length)]!;
    if (kind === 'snatch') {
      const spot = kerbSpot(w.edge, w.along);
      return { offer: { ...base, kind, target: { ...spot, type, colour }, payout: roundPay(250 + run * 0.5) }, rngState: rng };
    }
    // A Tail's car waits just up the street from the marker, and must be able to reach its destination.
    if (distance(marker, work) > TAIL_MARKER_RANGE) continue;
    if (!Number.isFinite(distancesTo(graph, d.edge.from)[w.edge.to]!)) continue;
    const heading = Math.atan2(w.edge.dir.x, w.edge.dir.z);
    return {
      offer: { ...base, kind, target: { position: work, heading, type, colour }, payout: roundPay(200 + run * 0.6) },
      rngState: rng,
    };
  }
  return { offer: null, rngState: rng };
}

/** Where the work of a Job happens: the crew pickup, or the marked car. */
function workPoint(site: JobSite): Vec2 {
  return site.kind === 'getaway' ? site.pickup : site.target.position;
}

/** The way on from an edge for a Tail's car heading to its destination edge (shortest path, cached). */
export function tailRoute(graph: RoadGraph, destination: RoadEdge, dist: Float64Array, edge: RoadEdge): number | null {
  // Like ordinary traffic it never U-turns, except at a dead end where there is no other way.
  const all = graph.outgoing.get(edge.to) ?? [];
  const forward = all.filter((id) => graph.edges[id]!.to !== edge.from);
  const options = forward.length > 0 ? forward : all;
  if (options.includes(destination.id)) return destination.id;
  let best: number | null = null;
  let bestCost = Infinity;
  options.forEach((id) => {
    const cost = graph.edges[id]!.length + dist[graph.edges[id]!.to]!;
    if (cost < bestCost) {
      bestCost = cost;
      best = id;
    }
  });
  return best;
}

function stockOffers(
  offers: readonly JobOffer[],
  nextJobId: number,
  graph: RoadGraph,
  layout: WorldLayout,
  rngState: number,
  /** Where she is: a new marker never appears on top of her. */
  near: Vec2 | null = null,
  kinds?: readonly JobKind[],
): { offers: JobOffer[]; nextJobId: number; rngState: number } {
  const stocked = [...offers];
  let id = nextJobId;
  let rng = rngState;
  while (stocked.length < MAX_OFFERS) {
    const avoid = [...stocked.flatMap((o) => [o.marker, workPoint(o), o.dropOff]), ...(near ? [near] : [])];
    const made = generateOffer(graph, layout, id, avoid, rng, kinds);
    rng = made.rngState;
    if (!made.offer) break;
    stocked.push(made.offer);
    id++;
  }
  return { offers: stocked, nextJobId: id, rngState: rng };
}

function fixedOffers(sites: readonly JobSite[], firstId: number, layout: WorldLayout): JobOffer[] {
  return sites.map((s, i): JobOffer => ({ ...s, id: firstId + i, district: districtAt(layout, s.marker.x, s.marker.z) }));
}

/** The Jobs on offer at the start of a Night: fixed sites if given, else seeded ones. */
export function createJobs(
  graph: RoadGraph,
  layout: WorldLayout,
  sites: readonly JobSite[] | undefined,
  rngState: number,
  kinds: readonly JobKind[] = ['getaway', 'snatch', 'tail'],
): JobState {
  const base = { active: null, restockAt: 0, lastResult: null, kinds };
  if (sites) {
    const offers = fixedOffers(sites, 0, layout);
    return { ...base, offers, nextJobId: offers.length, fixedSites: sites, rngState };
  }
  const stocked = stockOffers([], 0, graph, layout, rngState, null, kinds);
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

export interface Accepted {
  readonly jobs: JobState;
  readonly incidents: Incident[];
}

/** Accept an offer: it leaves the map and becomes the active Job. */
export function acceptJob(jobs: JobState, offerId: number, f: JobFacts): Accepted {
  const offer = jobs.offers.find((o) => o.id === offerId);
  if (!offer || jobs.active) return { jobs, incidents: [] };
  const active: ActiveJob = {
    offer,
    stage: offer.kind === 'getaway' ? 'collect-crew' : offer.kind === 'snatch' ? 'take-target' : 'tail',
    startedAt: f.tick,
    vehicleId: null,
    takeWitnesses: null,
    suspicion: 0,
    peakSuspicion: 0,
    lostTicks: 0,
    setOff: false,
    boardingTicks: 0,
    witnesses: 0,
    peakHeat: 0,
  };
  return {
    jobs: { ...jobs, offers: jobs.offers.filter((o) => o.id !== offerId), active },
    incidents: [{ kind: 'job-started', ...facts(offer, f) }],
  };
}

/**
 * A Snatch's marked car still waiting to be parked: the world parks it as soon as its kerb spot is
 * clear of other vehicles and of her, then calls `withJobVehicle`.
 */
export function pendingTarget(jobs: JobState): { kind: 'snatch' | 'tail'; target: SnatchTarget } | null {
  const active = jobs.active;
  if (!active || active.vehicleId !== null || active.offer.kind === 'getaway') return null;
  return { kind: active.offer.kind, target: active.offer.target };
}

/** A Tail's car that is parked and waiting for her to come near, or null. */
export function tailWaiting(jobs: JobState): number | null {
  const active = jobs.active;
  if (active?.offer.kind !== 'tail' || active.setOff || active.vehicleId === null) return null;
  return active.vehicleId;
}

/** The Tail's car has moved off: suspicion and the lost timer start counting. */
export function withTailSetOff(jobs: JobState): JobState {
  return jobs.active ? { ...jobs, active: { ...jobs.active, setOff: true } } : jobs;
}

/** Record the id the world gave the Snatch's marked car. */
export function withJobVehicle(jobs: JobState, vehicleId: number): JobState {
  return jobs.active ? { ...jobs, active: { ...jobs.active, vehicleId } } : jobs;
}

export interface JobTick extends JobFacts {
  readonly graph: RoadGraph;
  readonly heat: number;
  readonly arrested: boolean;
  /** Reports filed by Witnesses this tick. */
  readonly newWitnesses: number;
  /** Vehicles taken this tick, and how many Witnesses saw each taking. */
  readonly takings: readonly { readonly vehicleId: number; readonly witnesses: number }[];
  /** Tail: how far she is from the followed car, and whether its driver can see her clearly. */
  readonly tail: { readonly distance: number; readonly inView: boolean } | null;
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
  /** A Snatch's marked car she never took, to clear away now its Job has failed. */
  readonly removeVehicle?: number;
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
    // The scattering crew (or a buyer's tip-off) costs Heat only for a wreck she was driving into.
    heatPenalty: reason === 'wrecked' && (active.stage === 'shake-police' || active.stage === 'deliver') ? WRECK_HEAT : 0,
    ...(active.stage === 'take-target' && active.vehicleId !== null ? { removeVehicle: active.vehicleId } : {}),
  };
}

/** The clean-work bonus: a share of the payout for few Witnesses, and another for keeping Heat low. */
export function cleanBonus(payout: number, witnesses: number, peakHeat: number): number {
  const shares = (witnesses <= CLEAN_WITNESSES ? 1 : 0) + (peakHeat <= CLEAN_PEAK_HEAT ? 1 : 0);
  return Math.round(payout * BONUS_SHARE * shares);
}

/**
 * What a completed Job pays. A Getaway pays its payout plus the clean-work bonus. A Snatch pays less
 * for every Witness to the take, and its first bonus share is for an unseen take instead of few Witnesses.
 */
export function jobPay(
  active: Pick<ActiveJob, 'offer' | 'witnesses' | 'peakHeat' | 'takeWitnesses' | 'peakSuspicion'>,
): { payout: number; bonus: number } {
  const full = active.offer.payout;
  if (active.offer.kind === 'getaway') return { payout: full, bonus: cleanBonus(full, active.witnesses, active.peakHeat) };
  if (active.offer.kind === 'tail') {
    // A clean Tail: the driver never grew more than a little suspicious, and Heat stayed low.
    const shares = (active.peakSuspicion < CLEAN_SUSPICION ? 1 : 0) + (active.peakHeat <= CLEAN_PEAK_HEAT ? 1 : 0);
    return { payout: full, bonus: Math.round(full * BONUS_SHARE * shares) };
  }
  const seen = active.takeWitnesses ?? 0;
  const payout = Math.round(full * Math.max(WITNESSED_FLOOR, 1 - WITNESSED_CUT * seen));
  const shares = (seen === 0 ? 1 : 0) + (active.peakHeat <= CLEAN_PEAK_HEAT ? 1 : 0);
  return { payout, bonus: Math.round(full * BONUS_SHARE * shares) };
}

function complete(jobs: JobState, active: ActiveJob, t: JobTick): JobUpdate {
  const { payout, bonus } = jobPay(active);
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
    const stocked = stockOffers(jobs.offers, jobs.nextJobId, t.graph, t.layout, jobs.rngState, t.protagonist.position, jobs.kinds);
    return { ...idle, jobs: { ...jobs, offers: stocked.offers, nextJobId: stocked.nextJobId, rngState: stocked.rngState } };
  }

  const tracked: ActiveJob = { ...active, witnesses: active.witnesses + t.newWitnesses, peakHeat: Math.max(active.peakHeat, t.heat) };
  if (t.arrested) return fail(jobs, tracked, 'arrested', t);
  const jobCar = tracked.vehicleId === null ? undefined : t.vehicles.find((v) => v.id === tracked.vehicleId);
  if (tracked.vehicleId !== null && (!jobCar || jobCar.stalled)) return fail(jobs, tracked, 'wrecked', t);

  const car = drivenVehicle(t.protagonist, t.vehicles);
  const going = (next: ActiveJob): JobUpdate => ({ jobs: { ...jobs, active: next }, incidents: [], earned: 0, alarm: null, heatPenalty: 0 });
  const { offer } = tracked;

  if (tracked.stage === 'collect-crew' && offer.kind === 'getaway') {
    const ready = car !== null && car.type !== 'scooter' && stoppedNear(car, offer.pickup);
    const boardingTicks = ready ? tracked.boardingTicks + 1 : 0;
    if (boardingTicks < BOARDING_TICKS || !car) return going({ ...tracked, boardingTicks });
    return {
      jobs: { ...jobs, active: { ...tracked, stage: 'shake-police', vehicleId: car.id, boardingTicks: 0 } },
      incidents: [{ kind: 'crew-collected', ...facts(offer, t), witnessCount: 1 }],
      earned: 0,
      alarm: { at: offer.pickup, vehicle: car },
      heatPenalty: 0,
    };
  }

  if (tracked.stage === 'tail') {
    if (!jobCar || !t.tail || !tracked.setOff) return going(tracked);
    // Getting into the car she is meant to be following blows the Tail at once.
    if (t.protagonist.mode === 'driving' && t.protagonist.vehicleId === jobCar.id) return fail(jobs, { ...tracked, suspicion: 1 }, 'spotted', t);
    const { distance: gap, inView } = t.tail;
    const rate = gap < TAIL_TOO_CLOSE ? SUSPICION_CLOSE_RATE : gap < TAIL_IN_VIEW && inView ? SUSPICION_VIEW_RATE : -SUSPICION_FADE_RATE;
    const suspicion = Math.min(1, Math.max(0, tracked.suspicion + rate / 60));
    const lostTicks = gap > TAIL_LOST_DISTANCE ? tracked.lostTicks + 1 : 0;
    const next: ActiveJob = { ...tracked, suspicion, peakSuspicion: Math.max(tracked.peakSuspicion, suspicion), lostTicks };
    if (suspicion >= 1) return fail(jobs, next, 'spotted', t);
    if (lostTicks >= TAIL_LOST_TICKS) return fail(jobs, next, 'lost', t);
    if (distance(jobCar.position, offer.dropOff) <= TAIL_ARRIVED) return complete(jobs, next, t);
    return going(next);
  }

  if (tracked.stage === 'take-target') {
    // The take itself: she gets into the marked car. Who saw it decides the pay.
    const taking = t.takings.find((x) => x.vehicleId === tracked.vehicleId);
    if (car === null || car.id !== tracked.vehicleId) return going(tracked);
    return going({ ...tracked, stage: 'deliver', takeWitnesses: taking?.witnesses ?? 0 });
  }

  const delivered = car !== null && car.id === tracked.vehicleId && stoppedNear(car, offer.dropOff) && t.heat <= 0;
  if (delivered) return complete(jobs, tracked, t);
  return going(tracked);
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
  const jobCar = vehicles.find((v) => v.id === active.vehicleId);
  const objective = ((): JobObjective => {
    if (active.stage === 'collect-crew' && offer.kind === 'getaway') {
      const atPickup = distance(protagonist.position, offer.pickup) <= STOP_REACH * 2;
      if (atPickup && (!car || car.type === 'scooter')) return { kind: 'need-car', at: offer.pickup };
      if (active.boardingTicks > 0) return { kind: 'crew-boarding', at: offer.pickup, progress: active.boardingTicks / BOARDING_TICKS };
      return { kind: 'collect-crew', at: offer.pickup };
    }
    if (active.stage === 'tail' && offer.kind === 'tail') {
      const at = jobCar ? { x: jobCar.position.x, z: jobCar.position.z } : offer.target.position;
      return {
        kind: 'tail',
        at,
        type: offer.target.type,
        colour: offer.target.colour,
        suspicion: active.suspicion,
        losing: active.lostTicks / TAIL_LOST_TICKS,
        moving: active.setOff,
      };
    }
    if (active.stage === 'take-target' && offer.kind === 'snatch') {
      // The drop-off stays hidden until she has the car.
      const at = jobCar ? { x: jobCar.position.x, z: jobCar.position.z } : offer.target.position;
      return { kind: 'take-target', at, type: offer.target.type, colour: offer.target.colour };
    }
    if (jobCar && car?.id !== jobCar.id) {
      const at = { x: jobCar.position.x, z: jobCar.position.z };
      return offer.kind === 'getaway' ? { kind: 'return-to-crew', at } : { kind: 'return-to-target', at };
    }
    return heat > 0 ? { kind: 'lose-heat', at: offer.dropOff } : { kind: 'reach-drop-off', at: offer.dropOff };
  })();
  // After a witnessed take, show what the Snatch will now pay.
  const payout = active.takeWitnesses === null ? offer.payout : jobPay(active).payout;
  return { id: offer.id, kind: offer.kind, stage: active.stage, payout, vehicleId: active.vehicleId, objective };
}
