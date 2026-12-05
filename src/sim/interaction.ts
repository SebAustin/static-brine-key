import type { Incident } from './incident';
import { districtAt, type WorldLayout } from './layout';
import { headingOf, rotate, type Vec3 } from './math';
import { RAPIER } from './physics';
import type { JobKind } from './jobs';
import type { ServiceOffer } from './services';
import { createFootBody, FOOT_CENTRE_HEIGHT, footShape, removeFootBody, type FootBody, type ProtagonistState } from './protagonist';
import type { VehicleState } from './vehicle';
import { VEHICLE_SPECS } from './vehicle-spec';

/** What pressing interact would do right now, for the HUD prompt. */
export type InteractionOffer =
  | { readonly kind: 'enter' | 'take'; readonly vehicleId: number }
  | ServiceOffer
  | { readonly kind: 'accept-job'; readonly jobId: number; readonly jobKind: JobKind; readonly payout: number }
  | null;

/** Getting into a vehicle, as opposed to using a service. */
export type VehicleOffer = { readonly kind: 'enter' | 'take'; readonly vehicleId: number };

/** She can only get out of, or into, a vehicle moving slower than this (m/s), in any direction. */
const STOPPED_SPEED = 3;

/** Ground speed in any direction: a car sliding sideways has little forward speed but is not stopped. */
function groundSpeed(vehicle: VehicleState): number {
  const { x, z } = vehicle.velocity;
  return Math.sqrt(x * x + z * z);
}
/** How far from a vehicle's bodywork she can be and still reach a door. */
const REACH = 2;

/** Distance from a point to a vehicle's rotated footprint on the ground (0 if inside it). */
function distanceToBodywork(vehicle: VehicleState, x: number, z: number): number {
  const h = VEHICLE_SPECS[vehicle.type].halfExtents;
  const q = vehicle.rotation;
  const local = rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, { x: x - vehicle.position.x, y: 0, z: z - vehicle.position.z });
  const dx = Math.max(Math.abs(local.x) - h.x, 0);
  const dz = Math.max(Math.abs(local.z) - h.z, 0);
  return Math.sqrt(dx * dx + dz * dz);
}

export function interactionOffer(protagonist: ProtagonistState, vehicles: readonly VehicleState[]): VehicleOffer | null {
  if (protagonist.mode !== 'on-foot') return null;
  const { x, z } = protagonist.position;
  const reachable = vehicles
    // A wrecked vehicle is never offered: she would be stuck in a car that cannot move.
    .filter((v) => !v.stalled && v.owner !== 'police' && groundSpeed(v) < STOPPED_SPEED)
    .map((v) => ({ v, d: distanceToBodywork(v, x, z) }))
    .filter(({ d }) => d <= REACH)
    .sort((a, b) => a.d - b.d || a.v.id - b.v.id);
  const nearest = reachable[0]?.v;
  if (!nearest) return null;
  return { kind: nearest.owner === 'protagonist' || nearest.taken ? 'enter' : 'take', vehicleId: nearest.id };
}

/** A free spot beside a vehicle to step out to: driver's side first, then passenger side, then behind. */
function exitSpot(world: RAPIER.World, vehicle: VehicleState): Vec3 | null {
  const h = VEHICLE_SPECS[vehicle.type].halfExtents;
  const candidates: readonly Vec3[] = [
    { x: h.x + 0.9, y: 0, z: 0 },
    { x: -(h.x + 0.9), y: 0, z: 0 },
    { x: 0, y: 0, z: -(h.z + 1) },
  ];
  const shape = footShape();
  const free = candidates
    .map((local) => {
      const offset = rotate(vehicle.rotation, local);
      return { x: vehicle.position.x + offset.x, y: FOOT_CENTRE_HEIGHT + 0.05, z: vehicle.position.z + offset.z };
    })
    .find((at) => world.intersectionWithShape(at, { x: 0, y: 0, z: 0, w: 1 }, shape) === null);
  return free ?? null;
}

export interface InteractionResult {
  readonly protagonist: ProtagonistState;
  readonly vehicles: readonly VehicleState[];
  readonly foot: FootBody | null;
  readonly incidents: readonly Incident[];
  /** A traffic driver she pulled from their car: they bolt from this spot. */
  readonly ejectedDriver: { readonly vehicleId: number; readonly at: Vec3 } | null;
}

/** Apply one press of interact: get out, get in, or take a vehicle. Returns unchanged state if nothing applies. */
export function interact(
  world: RAPIER.World,
  layout: WorldLayout,
  tick: number,
  protagonist: ProtagonistState,
  vehicles: readonly VehicleState[],
  foot: FootBody | null,
): InteractionResult {
  const unchanged: InteractionResult = { protagonist, vehicles, foot, incidents: [], ejectedDriver: null };

  if (protagonist.mode === 'driving') {
    const car = vehicles.find((v) => v.id === protagonist.vehicleId);
    if (!car || groundSpeed(car) >= STOPPED_SPEED) return unchanged;
    const at = exitSpot(world, car);
    if (!at) return unchanged;
    return {
      protagonist: {
        mode: 'on-foot',
        position: at,
        heading: headingOf(car.rotation),
        verticalSpeed: 0,
        groundSpeed: 0,
        outfit: protagonist.outfit,
      },
      vehicles: vehicles.map((v) => (v.id === car.id ? { ...v, driver: null } : v)),
      foot: createFootBody(world, at),
      incidents: [],
      ejectedDriver: null,
    };
  }

  const offer = interactionOffer(protagonist, vehicles);
  const target = offer && vehicles.find((v) => v.id === offer.vehicleId);
  if (!offer || !target) return unchanged;
  // A traffic driver bolts from the driver's side; she gets in from wherever she stands.
  const ejectedDriver =
    target.driver === 'traffic' ? { vehicleId: target.id, at: exitSpot(world, target) ?? target.position } : null;
  if (foot) removeFootBody(world, foot);

  const incidents: Incident[] =
    offer.kind === 'take'
      ? [
          {
            kind: 'vehicle-taken',
            tick,
            vehicleId: target.id,
            vehicleType: target.type,
            colour: target.colour,
            district: districtAt(layout, target.position.x, target.position.z),
            position: target.position,
            outfit: protagonist.outfit,
            // Filled in once Witnesses are known (world.ts).
            witnessCount: 0,
          },
        ]
      : [];
  return {
    protagonist: {
      mode: 'driving',
      vehicleId: target.id,
      position: target.position,
      heading: headingOf(target.rotation),
      outfit: protagonist.outfit,
    },
    vehicles: vehicles.map((v) =>
      v.id === target.id ? { ...v, driver: 'protagonist' as const, taken: v.taken || offer.kind === 'take' } : v,
    ),
    foot: null,
    incidents,
    ejectedDriver,
  };
}
