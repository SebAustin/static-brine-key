import { fallbackDawnNews } from './fallback.js';
import { checkLines, factsFor, MAX_LINES, MIN_LINES, type BroadcastFacts, type BroadcastResponse, type FallbackReason } from './lines.js';
import { parseBroadcastRequest } from './request.js';

/**
 * The Broadcast endpoint's logic (the second test seam). It is independent of Vercel and of any
 * model SDK: the model call comes in as `generate`, so tests stub it at the Gateway boundary.
 */

/** The fixed system prompt. Players never get any text into the prompt: only checked facts follow it. */
export const SYSTEM_PROMPT = [
  'You write the Dawn News for KBRN-adjacent morning radio on Brine Key, a fictional subtropical island with four districts: the Marina, the Motel Strip, the Causeway and the Backroads.',
  'Voice: dry, warm, a little wry, like a small-town morning anchor who has seen it all. PG-13. No profanity, no slurs, no cruelty.',
  'You report only what the facts you are given say happened overnight. Do not invent events, people, numbers, places or names. Do not name the driver; she is unidentified.',
  'Never mention real people, real brands, real companies, real cities or countries, or anything outside Brine Key. Never mention guns, shooting or weapons: nobody on Brine Key carries one.',
  `Reply with JSON only, shaped {"lines":[{"speaker":"anchor"|"reporter","text":string}]}, ${MIN_LINES} to ${MAX_LINES} lines, each under 200 characters, opening with the anchor and closing with the anchor.`,
  'If the facts show the debt was repaid, close with a short, quietly triumphant line about a settled debt; if it failed, close with a short, sombre line about the station going silent.',
].join('\n');

export function userPrompt(facts: BroadcastFacts): string {
  return `Facts about last night (Night ${facts.night}), as JSON:\n${JSON.stringify(facts)}`;
}

/** Calls the model; must resolve to its JSON text, or reject (timeout, cap hit, network). */
export type Generate = (input: { system: string; prompt: string; signal: AbortSignal }) => Promise<string>;

export interface HandlerOptions {
  readonly generate: Generate | null;
  /** Give up on the model after this long and air the fallback. */
  readonly timeoutMs: number;
  /** Decide whether a model failure was the spending cap (so the response says so). */
  readonly isCapError?: (error: unknown) => boolean;
}

export interface HandlerResult {
  readonly status: number;
  readonly body: BroadcastResponse | { readonly error: string };
}

const fallback = (facts: BroadcastFacts, reason: FallbackReason): HandlerResult => ({
  status: 200,
  body: { lines: fallbackDawnNews(facts), live: false, reason },
});

/** Strip a ```json fence if the model added one, then parse. */
function parseJson(text: string): unknown {
  const bare = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(bare);
}

export async function handleBroadcast(raw: unknown, options: HandlerOptions): Promise<HandlerResult> {
  const parsed = parseBroadcastRequest(raw);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };
  const facts = factsFor(parsed.request);
  if (!options.generate) return fallback(facts, 'disabled');

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve('timeout');
    }, options.timeoutMs);
  });
  try {
    const text = await Promise.race([options.generate({ system: SYSTEM_PROMPT, prompt: userPrompt(facts), signal: controller.signal }), timeout]);
    if (text === 'timeout') return fallback(facts, 'timeout');
    let json: unknown;
    try {
      json = parseJson(text);
    } catch {
      return fallback(facts, 'invalid');
    }
    const checked = checkLines(json, facts);
    if (!checked.ok) return fallback(facts, 'invalid');
    return { status: 200, body: { lines: checked.lines, live: true } };
  } catch (error) {
    return fallback(facts, options.isCapError?.(error) ? 'cap' : 'error');
  } finally {
    clearTimeout(timer);
  }
}
