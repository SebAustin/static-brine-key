import type { BroadcastKind, BroadcastRequest, UndertowTrigger, WireIncident } from './request.js';

/** Who reads a line: the Dawn News anchor or reporter, Dex Marlow on The Undertow, or Rosa herself. */
export const SPEAKERS = ['anchor', 'reporter', 'dex', 'rosa'] as const;
export type Speaker = (typeof SPEAKERS)[number];

export interface BroadcastLine {
  readonly speaker: Speaker;
  readonly text: string;
  /** The server's signature: proof the speech endpoint may voice this line (absent offline). */
  readonly sig?: string;
  /** When the signature expires (seconds since the epoch). */
  readonly exp?: number;
}

/** Why a Broadcast is pre-written rather than live. */
export type FallbackReason = 'disabled' | 'timeout' | 'cap' | 'invalid' | 'error' | 'busy' | 'offline';

export interface BroadcastResponse {
  readonly lines: readonly BroadcastLine[];
  /** True when a model wrote the lines; false for the pre-written fallback. */
  readonly live: boolean;
  readonly reason?: FallbackReason;
}

export const MIN_LINES = 3;
export const MAX_LINES = 7;
export const MAX_LINE_LENGTH = 220;

/** How many lines each kind of Broadcast has, and who may read them. */
export const SHAPES: Readonly<Record<BroadcastKind, { readonly min: number; readonly max: number; readonly speakers: readonly Speaker[] }>> = {
  'dawn-news': { min: MIN_LINES, max: MAX_LINES, speakers: ['anchor', 'reporter'] },
  undertow: { min: 1, max: 3, speakers: ['dex'] },
};

/**
 * The facts a Broadcast may use, worked out from the request on the server. The model sees only
 * these (never the raw log), and the content check holds its lines to them.
 */
export interface BroadcastFacts {
  readonly kind: BroadcastKind;
  /** What set off an Undertow segment (null for the Dawn News). */
  readonly trigger: UndertowTrigger | null;
  /** The Incident behind the trigger, the latest of its kind (for an escape, the latest crime). */
  readonly latest: TriggerDetail | null;
  readonly night: number;
  readonly ending: 'repaid' | 'failed' | null;
  readonly debt: number;
  readonly moneyEarned: number;
  readonly counts: Readonly<Record<WireIncident['kind'], number>>;
  readonly witnesses: number;
  readonly districts: readonly string[];
  /** The vehicle most often involved, as "red muscle car", or null. */
  readonly vehicle: string | null;
  readonly outfit: string | null;
  readonly jobsDone: readonly string[];
  readonly jobsFailed: readonly string[];
  /** The first Incident of each kind, with its own place and look (so a line about an arrest names the arrest's car). */
  readonly first: Readonly<Partial<Record<WireIncident['kind'], IncidentDetail>>>;
  /** The Night's Weather in plain words ("a squall off the Gulf"), or null when it was clear or isn't known. */
  readonly weather: string | null;
}

export interface TriggerDetail extends IncidentDetail {
  readonly jobKind: string | null;
  readonly reason: string | null;
  readonly witnesses: number;
  readonly amount: number;
}

export interface IncidentDetail {
  readonly where: string | null;
  /** As "red muscle car", or null. */
  readonly vehicle: string | null;
  readonly outfit: string | null;
}

const DISTRICT_NAMES: Record<string, string> = { marina: 'the Marina', 'motel-strip': 'the Motel Strip', causeway: 'the Causeway', backroads: 'the Backroads' };
const VEHICLE_NAMES: Record<string, string> = { hatchback: 'hatchback', muscle: 'muscle car', van: 'van', scooter: 'scooter', cruiser: 'police cruiser' };
const OUTFIT_NAMES: Record<string, string> = { 'pink-jacket': 'pink jacket', 'denim-jacket': 'denim jacket', 'black-hoodie': 'black hoodie', 'yellow-raincoat': 'yellow raincoat' };

function mostCommon<T>(values: readonly T[]): T | null {
  const counts = new Map<T, number>();
  values.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  let best: T | null = null;
  let bestCount = 0;
  counts.forEach((n, v) => {
    if (n > bestCount) {
      best = v;
      bestCount = n;
    }
  });
  return best;
}

const detail = (i: WireIncident): IncidentDetail => ({
  where: i.district ? DISTRICT_NAMES[i.district]! : null,
  vehicle: i.colour && i.vehicleType ? `${i.colour} ${VEHICLE_NAMES[i.vehicleType]}` : null,
  outfit: i.outfit ? OUTFIT_NAMES[i.outfit]! : null,
});

/** The Incident an Undertow trigger is about: the latest of its kind (an escape is from the latest crime). */
function triggerIncident(request: BroadcastRequest): WireIncident | undefined {
  const kinds: readonly WireIncident['kind'][] =
    request.trigger === 'chase-escaped' ? ['vehicle-taken', 'ram', 'crew-collected'] : request.trigger ? [request.trigger] : [];
  return [...request.incidents].reverse().find((i) => kinds.includes(i.kind));
}

export function factsFor(request: BroadcastRequest): BroadcastFacts {
  const counts = { 'vehicle-taken': 0, ram: 0, arrest: 0, 'job-started': 0, 'crew-collected': 0, 'job-completed': 0, 'job-failed': 0 };
  request.incidents.forEach((i) => counts[i.kind]++);
  const crimes = request.incidents.filter((i) => i.kind === 'vehicle-taken' || i.kind === 'ram');
  const looks = crimes.flatMap((i) => (i.colour && i.vehicleType ? [`${i.colour} ${VEHICLE_NAMES[i.vehicleType]}`] : []));
  const trigger = request.trigger ?? null;
  const latest = triggerIncident(request);
  return {
    kind: request.kind,
    trigger,
    latest: latest
      ? { ...detail(latest), jobKind: latest.jobKind, reason: latest.reason, witnesses: latest.witnesses, amount: latest.amount }
      : null,
    night: request.night,
    ending: request.ending,
    debt: request.debt,
    moneyEarned: request.moneyEarned,
    weather: request.weather === 'haze' ? 'thick haze' : request.weather === 'squall' ? 'a squall off the Gulf' : null,
    counts,
    witnesses: request.incidents.reduce((n, i) => n + i.witnesses, 0),
    districts: [...new Set(request.incidents.flatMap((i) => (i.district ? [DISTRICT_NAMES[i.district]!] : [])))],
    vehicle: mostCommon(looks),
    outfit: mostCommon(crimes.flatMap((i) => (i.outfit ? [OUTFIT_NAMES[i.outfit]!] : []))),
    jobsDone: request.incidents.filter((i) => i.kind === 'job-completed' && i.jobKind).map((i) => i.jobKind!),
    jobsFailed: request.incidents.filter((i) => i.kind === 'job-failed' && i.jobKind).map((i) => `${i.jobKind} (${i.reason ?? 'failed'})`),
    first: Object.fromEntries(
      [...new Set(request.incidents.map((i) => i.kind))].map((kind) => {
        return [kind, detail(request.incidents.find((x) => x.kind === kind)!)];
      }),
    ),
  };
}

/**
 * Words a Broadcast must never use: profanity and slurs (PG-13), firearms and weapons (ADR-0004),
 * and real brands or places that would break the fiction. Each is a regular expression matched
 * case-insensitively from a word start, so inflections and compounds ("shitty", "gunman",
 * "shotgun") are caught too.
 */
const BANNED: readonly RegExp[] = [
  /\b(fuck|shit|bitch|cunt|bastard|slut|whore|nigg|fag|retard|dick|piss|damn)\w*/,
  /\w*(gun|pistol|rifle|bullet|firearm|weapon|revolver|ammo|ammunition)\w*/,
  /\b(shot|shots|shoot|shooting|shooter|armed|knife|knives|stab\w*)\b/,
  /\b(ford|toyota|tesla|honda|ferrari|bmw|mercedes|chevrolet|chevy|porsche)\b/,
  /\b(miami|florida|america|usa|cnn|fox|bbc|twitter|facebook|instagram|tiktok|google)\b/,
];

/** Spelled-out numbers, held to the same rule as digits: only the facts' numbers may appear. */
const NUMBER_WORDS: Readonly<Record<string, number>> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, twenty: 20, dozen: 12, hundred: 100, thousand: 1000,
  single: 1, pair: 2, couple: 2,
};

/** Every number a line may mention: those in the facts (so the model cannot invent a figure). */
function allowedNumbers(facts: BroadcastFacts): Set<string> {
  const fromLatest = facts.latest ? [facts.latest.witnesses, facts.latest.amount] : [];
  const numbers = [facts.night, facts.debt, facts.moneyEarned, Math.abs(facts.moneyEarned), facts.witnesses, ...Object.values(facts.counts), ...fromLatest, 5, 6, 66.6];
  return new Set(numbers.flatMap((n) => [String(n), n.toLocaleString('en-US')]));
}

/**
 * Check a model's output: the right shape (schema), and content fit to air (length, no banned
 * words, no links or contact details, no numbers that are not in the facts). Returns the lines, or
 * a reason it was rejected.
 */
export function checkLines(raw: unknown, facts: BroadcastFacts): { ok: true; lines: BroadcastLine[] } | { ok: false; problem: string } {
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as { lines?: unknown }).lines)) return { ok: false, problem: 'not an object with a lines array' };
  const lines = (raw as { lines: unknown[] }).lines;
  const shape = SHAPES[facts.kind];
  if (lines.length < shape.min || lines.length > shape.max) return { ok: false, problem: `needs ${shape.min}-${shape.max} lines` };
  const numbers = allowedNumbers(facts);
  const checked: BroadcastLine[] = [];
  for (const line of lines) {
    if (typeof line !== 'object' || line === null) return { ok: false, problem: 'a line is not an object' };
    const { speaker, text } = line as { speaker?: unknown; text?: unknown };
    if (!(shape.speakers as readonly unknown[]).includes(speaker)) return { ok: false, problem: 'unknown speaker' };
    if (typeof text !== 'string') return { ok: false, problem: 'a line has no text' };
    const trimmed = text.trim();
    if (trimmed.length < 8 || trimmed.length > MAX_LINE_LENGTH) return { ok: false, problem: 'a line is too short or too long' };
    const lower = trimmed.toLowerCase();
    const banned = BANNED.map((pattern) => lower.match(pattern)).find((match) => match !== null);
    if (banned) return { ok: false, problem: `a line uses a banned word ("${banned[0]}")` };
    if (/https?:|www\.|@|\.com\b|#/.test(lower)) return { ok: false, problem: 'a line has a link or handle' };
    const invented = (trimmed.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,$/, '')).find((n) => !numbers.has(n));
    if (invented) return { ok: false, problem: `a line mentions a number not in the facts (${invented})` };
    // "One" also means "someone", so it is let through; every other number word must be a fact.
    const word = (lower.match(/[a-z]+/g) ?? []).find((w) => w !== 'one' && w in NUMBER_WORDS && !numbers.has(String(NUMBER_WORDS[w])));
    if (word) return { ok: false, problem: `a line mentions a number not in the facts ("${word}")` };
    checked.push({ speaker: speaker as Speaker, text: trimmed });
  }
  return { ok: true, lines: checked };
}
