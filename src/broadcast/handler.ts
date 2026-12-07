import { SETTING_PROMPT } from './setting.js';
import { fallbackDawnNews, fallbackUndertow } from './fallback.js';
import { checkLines, factsFor, MAX_LINES, MIN_LINES, type BroadcastFacts, type BroadcastResponse, type FallbackReason, type Speaker } from './lines.js';
import type { BroadcastKind } from './request.js';
import { parseBroadcastRequest } from './request.js';

/**
 * The Broadcast endpoint's logic (the second test seam). It is independent of Vercel and of any
 * model SDK: the model call comes in as `generate`, so tests stub it at the Gateway boundary.
 */

/** The fixed system prompt. Players never get any text into the prompt: only checked facts follow it. */
export const SYSTEM_PROMPT = [
  'You write the Dawn News for KBRN-adjacent morning radio on Brine Key, a fictional Gulf Coast barrier island with four districts: the Marina, the Motel Strip, the Causeway and the Backroads.',
  'If the facts give the weather, you may mention it in passing; never invent weather the facts do not give.',
  SETTING_PROMPT,
  'Voice: dry, warm, a little wry, like a small-town morning anchor who has seen it all. PG-13. No profanity, no slurs, no cruelty.',
  'You report only what the facts you are given say happened overnight. Do not invent events, people, numbers, places or names. Do not name the driver; she is unidentified.',
  'Never mention real people, real brands, real companies, real cities or countries, or anything outside Brine Key. Never mention guns, shooting or weapons: nobody on Brine Key carries one.',
  `Reply with JSON only, shaped {"lines":[{"speaker":"anchor"|"reporter","text":string}]}, ${MIN_LINES} to ${MAX_LINES} lines, each under 200 characters, opening with the anchor and closing with the anchor.`,
  'If the facts show the debt was repaid, close with a short, quietly triumphant line about a settled debt; if it failed, close with a short, sombre line about the station going silent.',
].join('\n');

/** Dex Marlow's voice for in-Night segments on The Undertow. Same rules on content as the news. */
export const UNDERTOW_PROMPT = [
  'You are Dex Marlow, host of The Undertow, KBRN 66.6, a pirate radio station on Brine Key, a fictional Gulf Coast barrier island with four districts: the Marina, the Motel Strip, the Causeway and the Backroads.',
  'If the facts give the weather, you may mention it in passing; never invent weather the facts do not give.',
  SETTING_PROMPT,
  'You break into the music for a moment to react to something that just happened tonight. You are sly, smooth and a little smug: a late-night DJ who used to share the show with someone and still keeps score. PG-13. No profanity, no slurs, no cruelty.',
  'React only to the trigger and the facts you are given. Do not invent events, people, numbers, places or names. Never name the driver; you only suspect who it is.',
  'Never mention real people, real brands, real companies, real cities or countries, or anything outside Brine Key. Never mention guns, shooting or weapons: nobody on Brine Key carries one.',
  'Reply with JSON only, shaped {"lines":[{"speaker":"dex","text":string}]}, 1 to 3 lines, each under 200 characters, ending by handing back to the music.',
].join('\n');

const PROMPTS: Readonly<Record<BroadcastKind, string>> = { 'dawn-news': SYSTEM_PROMPT, undertow: UNDERTOW_PROMPT };

export function userPrompt(facts: BroadcastFacts): string {
  if (facts.kind === 'undertow') {
    return `Just now: ${facts.trigger}. Facts about tonight so far (Night ${facts.night}), as JSON:\n${JSON.stringify(facts)}`;
  }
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
  /** Sign each line for the speech endpoint (server only; absent offline). */
  readonly sign?: (speaker: Speaker, text: string) => Promise<{ readonly sig: string; readonly exp: number }>;
}

export interface HandlerResult {
  readonly status: number;
  readonly body: BroadcastResponse | { readonly error: string };
}

const fallback = (facts: BroadcastFacts, reason: FallbackReason): HandlerResult => ({
  status: 200,
  body: { lines: facts.kind === 'undertow' ? fallbackUndertow(facts) : fallbackDawnNews(facts), live: false, reason },
});

/** Strip a ```json fence if the model added one, then parse. */
function parseJson(text: string): unknown {
  const bare = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(bare);
}

export async function handleBroadcast(raw: unknown, options: HandlerOptions): Promise<HandlerResult> {
  const result = await respond(raw, options);
  const { sign } = options;
  if (!sign || !('lines' in result.body)) return result;
  // Every line that airs, live or pre-written, may be voiced: sign them all.
  const lines = await Promise.all(result.body.lines.map(async (line) => ({ ...line, ...(await sign(line.speaker, line.text)) })));
  return { ...result, body: { ...result.body, lines } };
}

async function respond(raw: unknown, options: HandlerOptions): Promise<HandlerResult> {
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
    const text = await Promise.race([options.generate({ system: PROMPTS[facts.kind], prompt: userPrompt(facts), signal: controller.signal }), timeout]);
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
