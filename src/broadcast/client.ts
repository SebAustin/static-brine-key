import type { Incident } from '../sim';
import { handleBroadcast } from './handler.js';
import { SHAPES, type BroadcastResponse } from './lines.js';
import { MAX_INCIDENTS, MAX_MONEY, type BroadcastRequest, type WireIncident } from './request.js';

/** The client side of Broadcasts: shape the Night's Incidents for the endpoint, and never fail. */

/** Reduce the simulation's Incidents to the enums and numbers the endpoint accepts. */
export function toWire(incidents: readonly Incident[]): WireIncident[] {
  return incidents.map((i): WireIncident => ({
    kind: i.kind,
    district: i.district,
    vehicleType: 'vehicleType' in i ? i.vehicleType : null,
    colour: 'colour' in i ? i.colour : null,
    outfit: i.outfit,
    witnesses: Math.min(99, i.witnessCount),
    jobKind: 'jobKind' in i ? i.jobKind : null,
    reason: i.kind === 'job-failed' ? i.reason : null,
    amount: i.kind === 'job-completed' ? i.payout + i.bonus : i.kind === 'arrest' ? i.fine : 0,
  }));
}

export interface ClientOptions {
  /** Where the endpoint lives (default `/api/broadcast`). */
  readonly url?: string;
  /** Skip the network entirely and air the pre-written lines (`?ai=off`, settings). */
  readonly disabled?: boolean;
  readonly timeoutMs?: number;
  readonly fetch?: typeof fetch;
}

const clampWhole = (value: number, min: number, max: number): number =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;

/**
 * Bring a request inside the endpoint's ranges (a Free Night past 999, a fractional fine, a long
 * log), so it can't be refused: a refused request would leave the dawn with nothing to air.
 */
export function sanitise(request: BroadcastRequest): BroadcastRequest {
  return {
    ...request,
    night: clampWhole(request.night, 1, 999),
    debt: clampWhole(request.debt, 0, MAX_MONEY),
    moneyEarned: clampWhole(request.moneyEarned, -MAX_MONEY, MAX_MONEY),
    incidents: request.incidents.slice(-MAX_INCIDENTS).map((i) => ({
      ...i,
      witnesses: clampWhole(i.witnesses, 0, 99),
      amount: clampWhole(i.amount, 0, MAX_MONEY),
    })),
  };
}

/** The pre-written Broadcast for a request, built in the browser: used whenever the endpoint can't answer. */
export async function localBroadcast(raw: BroadcastRequest, reason: 'disabled' | 'offline'): Promise<BroadcastResponse> {
  const request = sanitise(raw);
  const result = await handleBroadcast(request, { generate: null, timeoutMs: 0 });
  if ('lines' in result.body) return { ...result.body, reason };
  // Still refused (an enum the endpoint doesn't know): air the quiet-Night lines rather than nothing.
  const quiet = await handleBroadcast({ ...request, incidents: [] }, { generate: null, timeoutMs: 0 });
  return { ...(quiet.body as BroadcastResponse), reason };
}

/**
 * Ask the Broadcast endpoint for lines. Any problem (no endpoint, a network error, a slow answer, a
 * bad reply) gives the pre-written lines instead: the Dawn News always airs.
 */
export async function requestBroadcast(raw: BroadcastRequest, options: ClientOptions = {}): Promise<BroadcastResponse> {
  const request = sanitise(raw);
  if (options.disabled) return localBroadcast(request, 'disabled');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 10_000);
  try {
    const response = await (options.fetch ?? fetch)(options.url ?? '/api/broadcast', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    if (!response.ok) return localBroadcast(request, 'offline');
    const body = (await response.json()) as Partial<BroadcastResponse>;
    // The reply must have the shape of the kind asked for: its speakers, and its number of lines.
    const shape = SHAPES[request.kind];
    const valid =
      Array.isArray(body.lines) &&
      body.lines.length >= shape.min &&
      body.lines.length <= shape.max &&
      body.lines.every((l) => typeof l?.text === 'string' && (shape.speakers as readonly unknown[]).includes(l.speaker) && (l.sig === undefined || typeof l.sig === 'string') && (l.exp === undefined || Number.isInteger(l.exp)));
    return valid ? { lines: body.lines!, live: body.live === true, ...(body.reason ? { reason: body.reason } : {}) } : localBroadcast(request, 'offline');
  } catch {
    return localBroadcast(request, 'offline');
  } finally {
    clearTimeout(timer);
  }
}
