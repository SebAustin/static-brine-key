import { MAX_LINE_LENGTH, SPEAKERS, type Speaker } from './lines.js';
import { verifyLine } from './signing.js';

/**
 * The speech endpoint's logic (independent of Vercel and the model SDK, like the Broadcast
 * handler). It voices a line the Broadcast endpoint signed, from cache when it can: an identical
 * line never reaches the provider twice on the same instance, and the CDN caches the response too.
 */
export type Speak = (input: { speaker: Speaker; text: string; signal: AbortSignal }) => Promise<Uint8Array>;

/** Where voiced lines are kept between requests (an in-memory map on each instance). */
export interface SpeechCache {
  get(key: string): Uint8Array | undefined;
  set(key: string, audio: Uint8Array): void;
}

export interface SpeechOptions {
  /** The signing key; without one, live speech is off and the client uses clips. */
  readonly secret: string | null;
  readonly speak: Speak | null;
  readonly cache: SpeechCache;
  readonly timeoutMs: number;
  readonly isCapError?: (error: unknown) => boolean;
  /** May this request call the provider (rate limits)? Asked only on a cache miss. */
  readonly allowMiss?: () => boolean;
  readonly now?: () => number;
}

export type SpeechResult =
  | { readonly status: 200; readonly audio: Uint8Array; readonly cached: boolean }
  | { readonly status: 400 | 403 | 502 | 503 | 504; readonly reason: 'invalid' | 'unsigned' | 'disabled' | 'cap' | 'busy' | 'error' | 'timeout' };

/** A small least-recently-used cache. */
export function memoryCache(limit: number): SpeechCache {
  const entries = new Map<string, Uint8Array>();
  return {
    get(key) {
      const audio = entries.get(key);
      if (audio) {
        entries.delete(key);
        entries.set(key, audio);
      }
      return audio;
    },
    set(key, audio) {
      entries.delete(key);
      entries.set(key, audio);
      if (entries.size > limit) entries.delete(entries.keys().next().value!);
    },
  };
}

export async function handleSpeech(query: { speaker: unknown; text: unknown; sig: unknown; exp: unknown }, options: SpeechOptions): Promise<SpeechResult> {
  const { speaker, text, sig } = query;
  const exp = typeof query.exp === 'string' && /^\d{1,12}$/.test(query.exp) ? Number(query.exp) : typeof query.exp === 'number' ? query.exp : NaN;
  if (!(SPEAKERS as readonly unknown[]).includes(speaker) || typeof text !== 'string' || typeof sig !== 'string' || !Number.isInteger(exp)) return { status: 400, reason: 'invalid' };
  if (text.length === 0 || text.length > MAX_LINE_LENGTH) return { status: 400, reason: 'invalid' };
  if (!options.secret || !options.speak) return { status: 503, reason: 'disabled' };
  if (!(await verifyLine(options.secret, speaker as Speaker, text, exp, sig, (options.now ?? Date.now)()))) return { status: 403, reason: 'unsigned' };

  // Keyed on the whole line (not a short hash), so two lines can never share audio.
  const key = `${speaker}\n${text}`;
  const hit = options.cache.get(key);
  if (hit) return { status: 200, audio: hit, cached: true };
  if (options.allowMiss && !options.allowMiss()) return { status: 503, reason: 'busy' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  try {
    const audio = await options.speak({ speaker: speaker as Speaker, text, signal: controller.signal });
    options.cache.set(key, audio);
    return { status: 200, audio, cached: false };
  } catch (error) {
    if (controller.signal.aborted) return { status: 504, reason: 'timeout' };
    if (options.isCapError?.(error)) return { status: 503, reason: 'cap' };
    // The Gateway's own rate limit (5 a minute on the free tier): the client uses its clips.
    if ((error as { statusCode?: number } | null)?.statusCode === 429) return { status: 503, reason: 'busy' };
    return { status: 502, reason: 'error' };
  } finally {
    clearTimeout(timer);
  }
}
