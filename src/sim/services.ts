import type { Service } from './layout';
import { policeCanSee } from './police';
import type { RAPIER } from './physics';
import { OUTFITS, type Outfit, type ProtagonistState } from './protagonist';
import { nextRandom } from './rng';
import type { VehicleState } from './vehicle';
import { VEHICLE_COLOURS, type VehicleColour } from './vehicle-spec';
import type { Report } from './witnesses';

/** What a respray costs. */
export const RESPRAY_FEE = 150;
/** What a change of clothes at a stash costs. */
export const OUTFIT_FEE = 40;
/** How close to a respray bay her vehicle must be. */
const BAY_REACH = 4;
/** How close to a wardrobe stash she must stand. */
const STASH_REACH = 2.5;
/** A vehicle must be nearly stopped in the bay. */
const BAY_SPEED = 1.5;

export type ServiceOffer =
  | { readonly kind: 'respray'; readonly available: boolean; readonly reason?: 'watched' | 'money'; readonly fee: number }
  | { readonly kind: 'change-clothes'; readonly available: boolean; readonly reason?: 'watched' | 'money'; readonly fee: number };

const near = (s: Service, x: number, z: number, reach: number) =>
  (s.position.x - x) ** 2 + (s.position.z - z) ** 2 <= reach * reach;

/** The service she is at, if any: a respray bay while driving, a wardrobe stash on foot. */
export function serviceAt(services: readonly Service[], protagonist: ProtagonistState, vehicle: VehicleState | null): Service | null {
  const { x, z } = protagonist.position;
  if (protagonist.mode === 'driving') {
    if (!vehicle || Math.sqrt(vehicle.velocity.x ** 2 + vehicle.velocity.z ** 2) >= BAY_SPEED) return null;
    return services.find((s) => s.kind === 'respray' && near(s, x, z, BAY_REACH)) ?? null;
  }
  return services.find((s) => s.kind === 'wardrobe' && near(s, x, z, STASH_REACH)) ?? null;
}

/** What the service she is at would do, given whether police can see her and what she can pay. */
export function serviceOffer(service: Service, watched: boolean, money: number): ServiceOffer {
  if (service.kind === 'wardrobe') {
    if (watched) return { kind: 'change-clothes', available: false, reason: 'watched', fee: OUTFIT_FEE };
    if (money < OUTFIT_FEE) return { kind: 'change-clothes', available: false, reason: 'money', fee: OUTFIT_FEE };
    return { kind: 'change-clothes', available: true, fee: OUTFIT_FEE };
  }
  if (watched) return { kind: 'respray', available: false, reason: 'watched', fee: RESPRAY_FEE };
  
  if (money < RESPRAY_FEE) return { kind: 'respray', available: false, reason: 'money', fee: RESPRAY_FEE };
  return { kind: 'respray', available: true, fee: RESPRAY_FEE };
}

/** Pick a fresh option at random among those no Report mentions (any other one if all are mentioned). */
function pickFresh<T>(options: readonly T[], current: T, mentioned: ReadonlySet<T>, rngState: number): { value: T; rngState: number } {
  const others = options.filter((o) => o !== current);
  const unmentioned = others.filter((o) => !mentioned.has(o));
  const pool = unmentioned.length > 0 ? unmentioned : others;
  const roll = nextRandom(rngState);
  return { value: pool[Math.floor(roll.value * pool.length)]!, rngState: roll.state };
}

/** A new paint colour that matches neither her vehicle's current one nor any reported colour. */
export function resprayColour(vehicle: VehicleState, reports: readonly Report[], rngState: number) {
  const mentioned = new Set(reports.flatMap((r) => (r.colour ? [r.colour.value] : [])));
  return pickFresh<VehicleColour>(VEHICLE_COLOURS, vehicle.colour, mentioned, rngState);
}

/** A new outfit that matches neither what she wears nor any reported outfit. */
export function freshOutfit(current: Outfit, reports: readonly Report[], rngState: number) {
  const mentioned = new Set(reports.flatMap((r) => (r.outfit ? [r.outfit.value] : [])));
  return pickFresh<Outfit>(OUTFITS, current, mentioned, rngState);
}

/** Can any police unit see her right now? */
export function watchedByPolice(
  world: RAPIER.World,
  policeIds: readonly number[],
  vehicles: readonly VehicleState[],
  protagonist: ProtagonistState,
): boolean {
  return vehicles.some((v) => policeIds.includes(v.id) && policeCanSee(world, v, protagonist.position));
}

export interface ServiceResult {
  readonly protagonist: ProtagonistState;
  readonly vehicles: readonly VehicleState[];
  readonly money: number;
  readonly rngState: number;
}

/** Use the service on offer: repaint her vehicle (paying the fee) or change her clothes. Refused offers change nothing. */
export function useService(
  offer: ServiceOffer,
  protagonist: ProtagonistState,
  vehicles: readonly VehicleState[],
  money: number,
  reports: readonly Report[],
  rngState: number,
): ServiceResult {
  if (!offer.available || money < offer.fee) return { protagonist, vehicles, money, rngState };
  if (offer.kind === 'change-clothes') {
    const outfit = freshOutfit(protagonist.outfit, reports, rngState);
    return { protagonist: { ...protagonist, outfit: outfit.value }, vehicles, money: money - offer.fee, rngState: outfit.rngState };
  }
  const car = protagonist.mode === 'driving' ? vehicles.find((v) => v.id === protagonist.vehicleId) : undefined;
  if (!car) return { protagonist, vehicles, money, rngState };
  const paint = resprayColour(car, reports, rngState);
  return {
    protagonist,
    vehicles: vehicles.map((v) => (v.id === car.id ? { ...v, colour: paint.value } : v)),
    money: money - offer.fee,
    rngState: paint.rngState,
  };
}
