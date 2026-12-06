import type { District } from './layout';
import type { Vec3 } from './math';
import type { Outfit } from './protagonist';
import type { VehicleColour, VehicleType } from './vehicle-spec';

/**
 * An Incident is a recorded fact about something the Protagonist did during a Night.
 * Incidents are the only source material for Broadcasts (see GLOSSARY.md).
 */
export type Incident =
  | VehicleTakenIncident
  | RamIncident
  | ArrestIncident
  | JobStartedIncident
  | CrewCollectedIncident
  | JobCompletedIncident
  | JobFailedIncident;
export type IncidentKind = Incident['kind'];

interface IncidentFacts {
  readonly tick: number;
  readonly district: District | null;
  readonly position: Vec3;
  /** What she was wearing. */
  readonly outfit: Outfit;
  /** How many people saw it and filed a Report. */
  readonly witnessCount: number;
}

/** The Protagonist took someone else's vehicle. Type and colour are the stolen vehicle's. */
export interface VehicleTakenIncident extends IncidentFacts {
  readonly kind: 'vehicle-taken';
  readonly vehicleId: number;
  readonly vehicleType: VehicleType;
  readonly colour: VehicleColour;
}

/** The Protagonist drove into another vehicle. Type and colour are those of the car she was driving. */
export interface RamIncident extends IncidentFacts {
  readonly kind: 'ram';
  readonly vehicleId: number;
  readonly victimVehicleId: number;
  readonly vehicleType: VehicleType;
  readonly colour: VehicleColour;
}

/** The police boxed her in and arrested her. Settles the Heat for a fine. */
export interface ArrestIncident extends IncidentFacts {
  readonly kind: 'arrest';
  readonly fine: number;
  /** What she was driving when caught, or null on foot. */
  readonly vehicleType: VehicleType | null;
  readonly colour: VehicleColour | null;
}

/** Facts every Job Incident carries: which Job, and what she was driving (null on foot). */
interface JobFacts extends IncidentFacts {
  readonly jobId: number;
  readonly jobKind: 'getaway' | 'snatch' | 'tail';
  readonly vehicleType: VehicleType | null;
  readonly colour: VehicleColour | null;
}

/** She accepted a Job at its marker. */
export interface JobStartedIncident extends JobFacts {
  readonly kind: 'job-started';
}

/** A Getaway crew got into her car, and the alarm went off: a caller describes the car. */
export interface CrewCollectedIncident extends JobFacts {
  readonly kind: 'crew-collected';
}

/** She finished a Job. The bonus rewards clean work: few Witnesses and low Heat. */
export interface JobCompletedIncident extends JobFacts {
  readonly kind: 'job-completed';
  readonly payout: number;
  readonly bonus: number;
  readonly witnesses: number;
  readonly peakHeat: number;
  readonly seconds: number;
}

/**
 * A Job failed: she was arrested, the Job's car was wrecked, dawn came first, or (Tail) the driver
 * spotted her or she lost the car. The Night goes on.
 */
export interface JobFailedIncident extends JobFacts {
  readonly kind: 'job-failed';
  readonly reason: 'arrested' | 'wrecked' | 'dawn' | 'spotted' | 'lost';
}
