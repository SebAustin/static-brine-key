/**
 * The Broadcast request: what the client sends the Broadcast endpoint. It carries only enums and
 * numbers taken from the Night's Incident log, never free text, so nothing a player types (or edits
 * in the browser) can reach the model's prompt. The server validates every field (ADR-0002).
 *
 * The enum lists are copied from the simulation rather than imported, so the server function does
 * not pull in the physics engine; a test keeps them in step.
 */
export const BROADCAST_KINDS = ['dawn-news', 'undertow'] as const;
export type BroadcastKind = (typeof BROADCAST_KINDS)[number];

/** What sets off an Undertow segment during the Night (a Dawn News has none). */
export const UNDERTOW_TRIGGERS = ['job-completed', 'job-failed', 'arrest', 'chase-escaped'] as const;
export type UndertowTrigger = (typeof UNDERTOW_TRIGGERS)[number];

export const WIRE_DISTRICTS = ['marina', 'motel-strip', 'causeway', 'backroads'] as const;
export const WIRE_VEHICLE_TYPES = ['hatchback', 'muscle', 'van', 'scooter', 'cruiser'] as const;
export const WIRE_COLOURS = ['teal', 'pink', 'white', 'black', 'red', 'yellow', 'silver', 'blue'] as const;
export const WIRE_OUTFITS = ['pink-jacket', 'denim-jacket', 'black-hoodie', 'yellow-raincoat'] as const;
export const WIRE_INCIDENT_KINDS = ['vehicle-taken', 'ram', 'arrest', 'job-started', 'crew-collected', 'job-completed', 'job-failed'] as const;
export const WIRE_JOB_KINDS = ['getaway', 'snatch', 'tail'] as const;
export const WIRE_WEATHER = ['clear', 'haze', 'squall'] as const;
export const WIRE_FAIL_REASONS = ['arrested', 'wrecked', 'dawn', 'spotted', 'lost'] as const;

/** One Incident, reduced to what a Broadcast may mention. */
export interface WireIncident {
  readonly kind: (typeof WIRE_INCIDENT_KINDS)[number];
  readonly district: (typeof WIRE_DISTRICTS)[number] | null;
  readonly vehicleType: (typeof WIRE_VEHICLE_TYPES)[number] | null;
  readonly colour: (typeof WIRE_COLOURS)[number] | null;
  readonly outfit: (typeof WIRE_OUTFITS)[number] | null;
  readonly witnesses: number;
  readonly jobKind: (typeof WIRE_JOB_KINDS)[number] | null;
  readonly reason: (typeof WIRE_FAIL_REASONS)[number] | null;
  /** Money involved (a payout plus bonus, or a fine), whole dollars. */
  readonly amount: number;
}

export interface BroadcastRequest {
  readonly kind: BroadcastKind;
  /** Set for an Undertow segment, null for the Dawn News. */
  readonly trigger?: UndertowTrigger | null;
  readonly night: number;
  /** How the story stands at this dawn: paid off, failed, or still owing `debt`. */
  readonly ending: 'repaid' | 'failed' | null;
  readonly debt: number;
  readonly moneyEarned: number;
  readonly incidents: readonly WireIncident[];
  /** The Night's Weather; absent or null when it isn't known. */
  readonly weather?: (typeof WIRE_WEATHER)[number] | null;
}

/** At most this many Incidents per request: a Night rarely has more, and it bounds the prompt. */
export const MAX_INCIDENTS = 300;
export const MAX_MONEY = 1_000_000;

const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === 'string' && (list as readonly string[]).includes(value);
const orNull = <T extends string>(list: readonly T[], value: unknown): T | null | undefined =>
  value === null || value === undefined ? null : oneOf(list, value) ? value : undefined;
const wholeNumber = (value: unknown, min: number, max: number): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : undefined;

/** Validate untrusted JSON as a Broadcast request. Returns an error message instead of throwing. */
export function parseBroadcastRequest(raw: unknown): { ok: true; request: BroadcastRequest } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'body must be a JSON object' };
  const body = raw as Record<string, unknown>;
  if (!oneOf(BROADCAST_KINDS, body.kind)) return { ok: false, error: 'unknown Broadcast kind' };
  const trigger = orNull(UNDERTOW_TRIGGERS, body.trigger);
  if (trigger === undefined || (body.kind === 'undertow') !== (trigger !== null)) {
    return { ok: false, error: 'an Undertow segment needs a known trigger, and only it has one' };
  }
  const night = wholeNumber(body.night, 1, 999);
  const debt = wholeNumber(body.debt, 0, MAX_MONEY);
  const moneyEarned = wholeNumber(body.moneyEarned, -MAX_MONEY, MAX_MONEY);
  if (night === undefined || debt === undefined || moneyEarned === undefined) return { ok: false, error: 'night, debt and moneyEarned must be whole numbers in range' };
  const ending = body.ending === null || body.ending === undefined ? null : body.ending;
  if (ending !== null && ending !== 'repaid' && ending !== 'failed') return { ok: false, error: 'unknown ending' };
  const weather = orNull(WIRE_WEATHER, body.weather);
  if (weather === undefined) return { ok: false, error: 'unknown weather' };
  if (!Array.isArray(body.incidents) || body.incidents.length > MAX_INCIDENTS) return { ok: false, error: `incidents must be an array of at most ${MAX_INCIDENTS}` };

  const incidents: WireIncident[] = [];
  for (const item of body.incidents as unknown[]) {
    if (typeof item !== 'object' || item === null) return { ok: false, error: 'each incident must be an object' };
    const i = item as Record<string, unknown>;
    const parsed = {
      kind: oneOf(WIRE_INCIDENT_KINDS, i.kind) ? i.kind : undefined,
      district: orNull(WIRE_DISTRICTS, i.district),
      vehicleType: orNull(WIRE_VEHICLE_TYPES, i.vehicleType),
      colour: orNull(WIRE_COLOURS, i.colour),
      outfit: orNull(WIRE_OUTFITS, i.outfit),
      witnesses: wholeNumber(i.witnesses ?? 0, 0, 99),
      jobKind: orNull(WIRE_JOB_KINDS, i.jobKind),
      reason: orNull(WIRE_FAIL_REASONS, i.reason),
      amount: wholeNumber(i.amount ?? 0, 0, MAX_MONEY),
    };
    if (Object.values(parsed).some((v) => v === undefined)) return { ok: false, error: 'an incident has an unknown or out-of-range field' };
    incidents.push(parsed as WireIncident);
  }
  return { ok: true, request: { kind: body.kind, trigger, night, ending, debt, moneyEarned, incidents, weather } };
}
