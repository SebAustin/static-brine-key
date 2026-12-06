import { generateSpeech } from 'ai';
import { isCapError } from '../src/broadcast/errors.js';
import { handleSpeech, memoryCache, type Speak } from '../src/broadcast/speech.js';
import { SPEECH_MODEL, VOICE_IDS } from '../src/broadcast/voices.js';

/**
 * GET /api/speech?speaker=dex&text=…&exp=…&sig=…: a Broadcast line, spoken (ADR-0003).
 *
 * Only lines the Broadcast endpoint signed are voiced, through ElevenLabs on the Vercel AI Gateway,
 * so the Gateway's credit stays the spending cap. Identical lines are served from this instance's
 * cache with no provider call, and Vercel's CDN caches the response as well.
 * Any refusal (no key, the cap, an error) tells the client to use its pre-recorded clips.
 *
 * Environment: BROADCAST_SIGNING_KEY (required for live speech), BROADCAST_AI=off (kill switch).
 */
const TIMEOUT_MS = 6000;
/** Provider calls (cache misses) allowed per caller, and per instance, each minute. */
const MISSES_PER_IP_PER_MINUTE = 20;
const MISSES_PER_INSTANCE_PER_MINUTE = 60;
const QUERY_KEYS = ['speaker', 'text', 'sig', 'exp'];
const cache = memoryCache(300);
const recent = new Map<string, number[]>();
let instanceMisses: number[] = [];

/** Rate limits count only calls that would reach the provider: cache hits are free. */
function allowMiss(ip: string, now: number): boolean {
  const window = (times: readonly number[]) => times.filter((t) => now - t < 60_000);
  instanceMisses = window(instanceMisses);
  const mine = window(recent.get(ip) ?? []);
  if (mine.length >= MISSES_PER_IP_PER_MINUTE || instanceMisses.length >= MISSES_PER_INSTANCE_PER_MINUTE) return false;
  recent.set(ip, [...mine, now]);
  instanceMisses.push(now);
  if (recent.size > 5000) recent.forEach((times, key) => times.every((t) => now - t >= 60_000) && recent.delete(key));
  return true;
}

const speak: Speak = async ({ speaker, text, signal }) => {
  const { audio } = await generateSpeech({ model: SPEECH_MODEL, text, voice: VOICE_IDS[speaker], maxRetries: 0, abortSignal: signal });
  return audio.uint8Array;
};

const refuse = (status: number, reason: string) =>
  new Response(JSON.stringify({ reason }), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  // Exactly the four parameters, once each: extra ones would only dodge the CDN's cache key.
  if ([...params.keys()].some((key) => !QUERY_KEYS.includes(key)) || QUERY_KEYS.some((key) => params.getAll(key).length !== 1)) return refuse(400, 'invalid');
  const ip = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const aiOn = process.env.BROADCAST_AI !== 'off';
  const result = await handleSpeech(
    { speaker: params.get('speaker'), text: params.get('text'), sig: params.get('sig'), exp: params.get('exp') },
    { secret: process.env.BROADCAST_SIGNING_KEY ?? null, speak: aiOn ? speak : null, cache, timeoutMs: TIMEOUT_MS, isCapError, allowMiss: () => allowMiss(ip, Date.now()) },
  );
  if (result.status !== 200) {
    if (result.reason !== 'invalid' && result.reason !== 'unsigned') console.warn(`speech fallback: ${result.reason}`);
    return refuse(result.status, result.reason);
  }
  return new Response(new Blob([result.audio as Uint8Array<ArrayBuffer>]), {
    headers: {
      'content-type': 'audio/mpeg',
      // The same signed line always sounds the same: the browser keeps it, and so does Vercel's CDN
      // (CDN-Cache-Control), until shortly after the signature expires.
      'cache-control': 'public, max-age=86400',
      'cdn-cache-control': 'public, max-age=86400',
      'x-speech-cache': result.cached ? 'hit' : 'miss',
    },
  });
}
