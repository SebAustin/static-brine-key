import { describe, expect, it } from 'vitest';
import { isCapError } from '../../src/broadcast/errors';
import { handleBroadcast } from '../../src/broadcast/handler';
import type { BroadcastResponse, Speaker } from '../../src/broadcast/lines';
import { expiryFor, signLine, verifyLine } from '../../src/broadcast/signing';
import { handleSpeech, memoryCache, type Speak, type SpeechOptions } from '../../src/broadcast/speech';
import { lineKey, VOICE_IDS } from '../../src/broadcast/voices';

const SECRET = 'test-signing-key';
const TEXT = 'This is Dex Marlow on The Undertow. Back to the music.';
const AUDIO = new Uint8Array([1, 2, 3]);
const NOW = Date.UTC(2026, 11, 6, 20, 30);
const EXP = expiryFor(NOW);

function counting(result: () => Promise<Uint8Array> = async () => AUDIO) {
  const calls: string[] = [];
  const speak: Speak = async ({ speaker, text }) => {
    calls.push(`${speaker}:${text}`);
    return result();
  };
  return { speak, calls };
}

const options = (overrides: Partial<SpeechOptions> = {}): SpeechOptions => ({
  secret: SECRET,
  speak: counting().speak,
  cache: memoryCache(10),
  timeoutMs: 1000,
  isCapError,
  now: () => NOW,
  ...overrides,
});

const query = async (speaker: Speaker, text: string, exp = EXP) => ({ speaker, text, exp: String(exp), sig: await signLine(SECRET, speaker, text, exp) });

describe('the speech endpoint', () => {
  it('serves an identical line from cache with no provider call', async () => {
    const { speak, calls } = counting();
    const shared = options({ speak });
    const q = await query('dex', TEXT);
    expect(await handleSpeech(q, shared)).toEqual({ status: 200, audio: AUDIO, cached: false });
    expect(await handleSpeech(q, shared)).toEqual({ status: 200, audio: AUDIO, cached: true });
    expect(calls).toHaveLength(1);
  });

  it('reports a spending-cap refusal or the Gateway’s rate limit, so the client plays its clips', async () => {
    const q = await query('anchor', TEXT);
    const capped = counting(async () => Promise.reject(Object.assign(new Error('Free tier users do not have access. Buy AI Gateway Credit'), { statusCode: 403 })));
    expect(await handleSpeech(q, options({ speak: capped.speak }))).toEqual({ status: 503, reason: 'cap' });
    const limited = counting(async () => Promise.reject(Object.assign(new Error('Rate limit exceeded'), { statusCode: 429 })));
    expect(await handleSpeech(q, options({ speak: limited.speak }))).toEqual({ status: 503, reason: 'busy' });
    const broken = counting(async () => Promise.reject(new Error('socket hang up')));
    expect(await handleSpeech(q, options({ speak: broken.speak }))).toEqual({ status: 502, reason: 'error' });
  });

  it('voices only lines the Broadcast endpoint signed, and only until the signature expires', async () => {
    const { speak, calls } = counting();
    const q = await query('dex', TEXT);
    expect(await handleSpeech({ ...q, text: 'Say whatever I like.' }, options({ speak }))).toEqual({ status: 403, reason: 'unsigned' });
    expect(await handleSpeech({ ...q, speaker: 'anchor' }, options({ speak }))).toEqual({ status: 403, reason: 'unsigned' });
    expect(await handleSpeech({ ...q, exp: String(EXP + 3600) }, options({ speak }))).toEqual({ status: 403, reason: 'unsigned' });
    expect(await handleSpeech({ ...q, sig: await signLine('another-key', 'dex', TEXT, EXP) }, options({ speak }))).toEqual({ status: 403, reason: 'unsigned' });
    const later = options({ speak, now: () => EXP * 1000 + 1 });
    expect(await handleSpeech(q, later)).toEqual({ status: 403, reason: 'unsigned' });
    expect(calls).toEqual([]);
  });

  it('counts rate limits only on provider calls: a cache hit is always allowed', async () => {
    const { speak, calls } = counting();
    const cache = memoryCache(10);
    const q = await query('dex', TEXT);
    await handleSpeech(q, options({ speak, cache }));
    const closed = options({ speak, cache, allowMiss: () => false });
    expect(await handleSpeech(q, closed)).toMatchObject({ status: 200, cached: true });
    expect(await handleSpeech(await query('dex', 'Another line entirely.'), closed)).toEqual({ status: 503, reason: 'busy' });
    expect(calls).toHaveLength(1);
  });

  it('refuses bad input, and is off without a key or with AI off', async () => {
    const q = await query('dex', TEXT);
    expect((await handleSpeech({ ...q, speaker: 'narrator' }, options())).status).toBe(400);
    expect((await handleSpeech({ ...q, text: 'x'.repeat(221) }, options())).status).toBe(400);
    expect((await handleSpeech({ ...q, sig: null }, options())).status).toBe(400);
    expect((await handleSpeech({ ...q, exp: 'soon' }, options())).status).toBe(400);
    expect(await handleSpeech(q, options({ secret: null }))).toEqual({ status: 503, reason: 'disabled' });
    expect(await handleSpeech(q, options({ speak: null }))).toEqual({ status: 503, reason: 'disabled' });
  });

  it('gives up on a slow provider', async () => {
    const slow: Speak = ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    expect(await handleSpeech(await query('dex', TEXT), options({ speak: slow, timeoutMs: 20 }))).toEqual({ status: 504, reason: 'timeout' });
  });

  it('keeps only the most recently used lines', () => {
    const cache = memoryCache(2);
    cache.set('a', AUDIO);
    cache.set('b', AUDIO);
    cache.get('a');
    cache.set('c', AUDIO);
    expect([cache.get('a'), cache.get('b'), cache.get('c')]).toEqual([AUDIO, undefined, AUDIO]);
  });
});

describe('signed Broadcast lines', () => {
  it('come back from the Broadcast endpoint signed for their speaker, live or pre-written', async () => {
    const request = { kind: 'undertow', trigger: 'arrest', night: 2, ending: null, debt: 6000, moneyEarned: 0, incidents: [] };
    const sign = async (speaker: Speaker, text: string) => ({ sig: await signLine(SECRET, speaker, text, EXP), exp: EXP });
    const body = (await handleBroadcast(request, { generate: null, timeoutMs: 0, sign })).body as BroadcastResponse;
    expect(body.lines.length).toBeGreaterThan(0);
    for (const line of body.lines) expect(await verifyLine(SECRET, line.speaker, line.text, line.exp!, line.sig!, NOW)).toBe(true);
    // Unsigned without a key (offline).
    const offline = (await handleBroadcast(request, { generate: null, timeoutMs: 0 })).body as BroadcastResponse;
    expect(offline.lines.every((l) => l.sig === undefined && l.exp === undefined)).toBe(true);
  });

  it('expire on the hour a day later, so a line signed within the hour has one URL', () => {
    expect(expiryFor(NOW)).toBe(expiryFor(NOW + 20 * 60 * 1000));
    expect(expiryFor(NOW) * 1000 - NOW).toBeGreaterThan(23 * 3600 * 1000);
  });
});

describe('voices', () => {
  it('gives each speaker a distinct voice, and each line a stable key', () => {
    expect(new Set(Object.values(VOICE_IDS)).size).toBe(Object.keys(VOICE_IDS).length);
    expect(lineKey('dex', TEXT)).toBe(lineKey('dex', TEXT));
    expect(lineKey('dex', TEXT)).not.toBe(lineKey('anchor', TEXT));
    expect(lineKey('dex', TEXT)).toMatch(/^dex-[0-9a-f]{8}$/);
  });
});
