import type { District } from './layout';
import type { Vec3 } from './math';
import type { VehicleColour, VehicleType } from './vehicle-spec';

/**
 * An Incident is a recorded fact about something the Protagonist did during a Night.
 * Incidents are the only source material for Broadcasts (see GLOSSARY.md).
 */
export type Incident = VehicleTakenIncident;

/** The Protagonist took someone else's vehicle. */
export interface VehicleTakenIncident {
  readonly kind: 'vehicle-taken';
  readonly tick: number;
  readonly vehicleId: number;
  readonly vehicleType: VehicleType;
  readonly colour: VehicleColour;
  readonly district: District | null;
  readonly position: Vec3;
}
