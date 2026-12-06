import type { InteractionOffer, JobKind, VehicleColour, VehicleType } from '../sim';

const TYPE_NAMES: Record<VehicleType, string> = {
  hatchback: 'hatchback',
  muscle: 'muscle car',
  van: 'van',
  scooter: 'scooter',
  cruiser: 'police car',
};

const JOB_LABELS: Record<JobKind, string> = { getaway: 'Getaway', snatch: 'Snatch', tail: 'Tail' };

/** A vehicle type as the HUD says it. */
export function vehicleName(type: VehicleType): string {
  return TYPE_NAMES[type];
}

/** The on-screen hint for what interact (E / Y) would do right now. */
export function interactionPrompt(
  offer: InteractionOffer,
  vehicles: readonly { readonly id: number; readonly type: VehicleType; readonly colour: VehicleColour }[],
): string {
  if (!offer) return '';
  if (offer.kind === 'change-clothes') {
    if (offer.reason === 'watched') return 'Stash · not with the police watching';
    if (offer.reason === 'money') return `Stash · needs $${offer.fee}`;
    return `E · Change clothes ($${offer.fee})`;
  }
  if (offer.kind === 'respray') {
    if (offer.reason === 'watched') return 'Respray · not with the police watching';
    if (offer.reason === 'money') return `Respray · needs $${offer.fee}`;
    return `E · Respray ($${offer.fee})`;
  }
  if (offer.kind === 'accept-job') return `E · Take the ${JOB_LABELS[offer.jobKind]} ($${offer.payout})`;
  const vehicle = vehicles.find((v) => v.id === offer.vehicleId);
  if (!vehicle) return '';
  return offer.kind === 'take' ? `E · Take the ${vehicle.colour} ${TYPE_NAMES[vehicle.type]}` : 'E · Get in';
}
