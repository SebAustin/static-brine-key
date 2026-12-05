import type { Incident } from './incident';
import type { ProtagonistState } from './protagonist';
import type { VehicleState } from './vehicle';
import type { Report } from './witnesses';

/**
 * Heat: how actively the police are hunting the Protagonist right now (see GLOSSARY.md).
 * 0 to 100, shown as five levels. It rises with witnessed crimes, holds while police can see her,
 * and cools once she has been out of their sight for a while.
 */
export const MAX_HEAT = 100;
export const HEAT_LEVELS = 5;
/** Out of police sight this long before Heat starts to cool. */
export const COOL_DELAY_TICKS = 20 * 60;
/** Heat lost per second while cooling. */
const COOL_RATE = 4;
/** Heat a fresh police sighting of a matching suspect sets at least. */
export const SIGHTING_HEAT = 25;
/** A Report counts against her for this long, unless an arrest settles it first. */
export const REPORT_ACTIVE_TICKS = 5 * 60 * 60;

/** How much one witnessed crime of each kind adds. Seen by the police themselves, it adds more. */
const SEVERITY: Record<Incident['kind'], number> = {
  'vehicle-taken': 22,
  ram: 14,
  arrest: 0,
  'job-started': 0,
  'crew-collected': 0,
  'job-completed': 0,
  'job-failed': 0,
};
const PER_EXTRA_WITNESS = 4;
const POLICE_SAW_IT = 30;

export type HeatStatus = 'cold' | 'searching' | 'pursued';

export interface HeatView {
  readonly value: number;
  /** 0 (cold) to 5. */
  readonly level: number;
  /** Cold, police searching for her, or police in sight and chasing. */
  readonly status: HeatStatus;
}

export function heatLevel(value: number): number {
  return Math.min(HEAT_LEVELS, Math.ceil(value / (MAX_HEAT / HEAT_LEVELS)));
}

/** Heat added by a crime: nothing if nobody saw it. */
export function crimeHeat(incident: Incident, policeWitnesses: number): number {
  if (incident.witnessCount === 0) return 0;
  const base = SEVERITY[incident.kind] + PER_EXTRA_WITNESS * (incident.witnessCount - 1);
  return base + (policeWitnesses > 0 ? POLICE_SAW_IT : 0);
}

/** Heat after one tick of cooling (or holding, while police can still see her). */
export function cool(heat: number, ticksSinceSighting: number, dt: number): number {
  if (ticksSinceSighting < COOL_DELAY_TICKS) return heat;
  return Math.max(0, heat - COOL_RATE * dt);
}

/** Reports that still count: filed within the active window and after her last arrest. */
export function activeReports(reports: readonly Report[], tick: number, settledAt: number): Report[] {
  return reports.filter((r) => r.tick > settledAt && tick - r.tick < REPORT_ACTIVE_TICKS);
}

/**
 * Does she look like someone in an active Report? Driving, police judge the vehicle (type and
 * colour, as reported). On foot, they judge her clothes.
 */
export function matchesReport(
  protagonist: ProtagonistState,
  vehicle: VehicleState | null,
  reports: readonly Report[],
): boolean {
  return reports.some((r) => {
    if (protagonist.mode === 'driving' && vehicle) {
      return r.vehicleType?.value === vehicle.type && r.colour?.value === vehicle.colour;
    }
    return r.outfit?.value === protagonist.outfit;
  });
}
