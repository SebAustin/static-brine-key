import type { InteractionOffer, VehicleColour, VehicleType } from '../sim';

const TYPE_NAMES: Record<VehicleType, string> = {
  hatchback: 'hatchback',
  muscle: 'muscle car',
  van: 'van',
  scooter: 'scooter',
  cruiser: 'police car',
};

/** The on-screen hint for what interact (E / Y) would do right now. */
export function interactionPrompt(
  offer: InteractionOffer,
  vehicles: readonly { readonly id: number; readonly type: VehicleType; readonly colour: VehicleColour }[],
): string {
  if (!offer) return '';
  const vehicle = vehicles.find((v) => v.id === offer.vehicleId);
  if (!vehicle) return '';
  return offer.kind === 'take' ? `E · Take the ${vehicle.colour} ${TYPE_NAMES[vehicle.type]}` : 'E · Get in';
}
