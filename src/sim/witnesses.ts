import type { IncidentKind, RamIncident, VehicleTakenIncident } from './incident';
import type { District } from './layout';
import type { Vec3 } from './math';
import { RAPIER } from './physics';
import { OUTFITS, type Outfit } from './protagonist';
import { randomInRange } from './rng';
import { VEHICLE_COLOURS, VEHICLE_TYPES, type VehicleColour, type VehicleType } from './vehicle-spec';

/** A detail as a Witness believes it, and how sure they are (0..1). They can be wrong. */
export interface Observed<T> {
  readonly value: T;
  readonly confidence: number;
}

/**
 * A Witness's description of a crime: what the vehicle and the Protagonist looked like, and where.
 * Fields are null when the Witness could not make them out.
 */
export interface Report {
  readonly id: number;
  readonly tick: number;
  readonly incidentKind: IncidentKind;
  /** Who filed it: an onlooker, or a caller phoning in an alarm (id -1). */
  readonly witness: { readonly kind: 'pedestrian' | 'driver' | 'police' | 'caller'; readonly id: number };
  readonly district: District | null;
  readonly position: Vec3;
  readonly vehicleType: Observed<VehicleType> | null;
  readonly colour: Observed<VehicleColour> | null;
  readonly outfit: Observed<Outfit> | null;
}

/** Someone who might see a crime: a pedestrian, a traffic driver at the wheel, or a police officer. */
export interface Onlooker {
  readonly kind: 'pedestrian' | 'driver' | 'police';
  readonly id: number;
  readonly eye: Vec3;
}

/** People further away than this do not notice anything. */
export const WITNESS_RANGE = 40;
/** Within this distance a Witness is sure of what they saw. */
const CERTAIN_WITHIN = 10;
const MIN_CONFIDENCE = 0.3;
/** Clothes are only made out on foot, or close up through a windscreen. */
const OUTFIT_RANGE_ON_FOOT = 30;
const OUTFIT_RANGE_DRIVING = 12;
/** Chance of misremembering a detail is (1 - confidence) times this. */
const MISTAKE_RATE = 0.7;
/** At most this many people report one crime: the closest. */
const MAX_WITNESSES = 6;
const SEE_THROUGH = RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC;

function distance(a: Vec3, b: Vec3): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
}

/** Can `eye` see `target`? Buildings and walls block the view; vehicles and people do not. */
function canSee(world: RAPIER.World, eye: Vec3, target: Vec3): boolean {
  const d = distance(eye, target);
  if (d < 0.5) return true;
  const dir = { x: (target.x - eye.x) / d, y: (target.y - eye.y) / d, z: (target.z - eye.z) / d };
  const hit = world.castRay(new RAPIER.Ray(eye, dir), d, true, SEE_THROUGH);
  // A tiny tolerance only: a thin wall just in front of the target must still block the view.
  return hit === null || hit.timeOfImpact >= d - 0.05;
}

/** Darkest at midnight: a Night's middle makes everyone less sure. */
function lightFactor(nightProgress: number): number {
  return 1 - 0.25 * Math.sin(Math.PI * Math.min(1, Math.max(0, nightProgress)));
}

function confidenceAt(d: number, nightProgress: number): number {
  const byDistance = d <= CERTAIN_WITHIN ? 1 : 1 - ((1 - MIN_CONFIDENCE) * (d - CERTAIN_WITHIN)) / (WITNESS_RANGE - CERTAIN_WITHIN);
  const raw = Math.max(MIN_CONFIDENCE, byDistance) * (d <= CERTAIN_WITHIN ? 1 : lightFactor(nightProgress));
  return Math.round(raw * 100) / 100;
}

/** Remember a detail, perhaps wrongly: a seeded roll swaps in another value when unsure. */
function recall<T>(truth: T, options: readonly T[], confidence: number, rngState: number): { observed: Observed<T>; rngState: number } {
  const slip = randomInRange(rngState, 0, 1);
  const choice = randomInRange(slip.state, 0, options.length - 1);
  if (slip.value >= (1 - confidence) * MISTAKE_RATE) return { observed: { value: truth, confidence }, rngState: choice.state };
  const others = options.filter((o) => o !== truth);
  const wrong = others[Math.min(others.length - 1, Math.floor(choice.value))] ?? truth;
  return { observed: { value: wrong, confidence }, rngState: choice.state };
}

export interface WitnessResult {
  readonly reports: readonly Report[];
  readonly witnesses: readonly Onlooker[];
  readonly rngState: number;
}

/**
 * Find who saw an Incident and what each of them reports. Deterministic: candidates are taken
 * closest first (ties by kind and id), and every random roll comes from the seeded RNG.
 */
/** The crimes a bystander can witness. */
export type WitnessableIncident = VehicleTakenIncident | RamIncident;

export function witness(
  world: RAPIER.World,
  incident: WitnessableIncident,
  onFoot: boolean,
  onlookers: readonly Onlooker[],
  nightProgress: number,
  firstReportId: number,
  rngState: number,
): WitnessResult {
  const target = { x: incident.position.x, y: incident.position.y + 0.8, z: incident.position.z };
  const seeing = onlookers
    .map((o) => ({ o, d: distance(o.eye, target) }))
    .filter(({ d }) => d <= WITNESS_RANGE)
    .sort((a, b) => a.d - b.d || a.o.kind.localeCompare(b.o.kind) || a.o.id - b.o.id)
    .filter(({ o }) => canSee(world, o.eye, target))
    .slice(0, MAX_WITNESSES);

  let rng = rngState;
  const reports = seeing.map(({ o, d }, i): Report => {
    const confidence = confidenceAt(d, nightProgress);
    const type = recall(incident.vehicleType, VEHICLE_TYPES, confidence, rng);
    const colour = recall(incident.colour, VEHICLE_COLOURS, confidence, type.rngState);
    const outfitVisible = d <= (onFoot ? OUTFIT_RANGE_ON_FOOT : OUTFIT_RANGE_DRIVING);
    const outfit = recall(incident.outfit, OUTFITS, confidence, colour.rngState);
    rng = outfit.rngState;
    return {
      id: firstReportId + i,
      tick: incident.tick,
      incidentKind: incident.kind,
      witness: { kind: o.kind, id: o.id },
      district: incident.district,
      position: incident.position,
      vehicleType: type.observed,
      colour: colour.observed,
      outfit: outfitVisible ? outfit.observed : null,
    };
  });
  return { reports, witnesses: seeing.map(({ o }) => o), rngState: rng };
}
