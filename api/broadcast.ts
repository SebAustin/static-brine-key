import { generateText } from 'ai';
import { handleBroadcast, type Generate } from '../src/broadcast/handler.js';
import type { Speaker } from '../src/broadcast/lines.js';
import { isCapError } from '../src/broadcast/errors.js';
import { parseBroadcastRequest } from '../src/broadcast/request.js';
import { expiryFor, signLine } from '../src/broadcast/signing.js';

/**
 * POST /api/broadcast: the Broadcast endpoint (ADR-0002, ADR-0003, ADR-0006).
 *
 * The browser sends the Night's Incident log as enums and numbers; this function turns it into checked
 * facts, asks Claude Haiku 5.5 through the Vercel AI Gateway for the words, checks them, and answers
 * with lines plus a live/fallback flag. The Gateway authenticates with the deployment's OIDC token
 * (or AI_GATEWAY_API_KEY): no secret ever reaches the client. The hard spending cap is the Gateway's
 * credit balance and budget (see README); every refusal, error or timeout airs pre-written lines.
 *
 * Environment: BROADCAST_AI=off forces the fallback (a kill switch).
 */
const MODEL = 'anthropic/claude-haiku-5.5';
const TIMEOUT_MS = 8000;
const MAX_BODY_BYTES = 64 * 1024;
/**
 * Best-effort, per-instance abuse limits. A player needs at most seven calls a Night (six Undertow
 * segments, 90 s apart, and the Dawn News), so two a minute at most.
 */
const PER_IP_PER_MINUTE = 6;
const PER_INSTANCE_PER_MINUTE = 120;
const MAX_TRACKED_IPS = 5000;

const recent = new Map<string, number[]>();
let instanceCalls: number[] = [];

function allowed(ip: string, now: number): boolean {
  const window = (times: readonly number[]) => times.filter((t) => now - t < 60_000);
  instanceCalls = window(instanceCalls);
  const mine = window(recent.get(ip) ?? []);
  if (mine.length >= PER_IP_PER_MINUTE || instanceCalls.length >= PER_INSTANCE_PER_MINUTE) return false;
  recent.set(ip, [...mine, now]);
  instanceCalls.push(now);
  // Forget only callers whose minute is over: clearing everyone would let rotating addresses reset
  // every window.
  if (recent.size > MAX_TRACKED_IPS) {
    recent.forEach((times, key) => {
      if (times.every((t) => now - t >= 60_000)) recent.delete(key);
    });
  }
  return true;
}

const generate: Generate = async ({ system, prompt, signal }) => {
  const { text } = await generateText({ model: MODEL, system, prompt, maxOutputTokens: 700, temperature: 0.8, maxRetries: 0, abortSignal: signal });
  return text;
};


const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function POST(request: Request): Promise<Response> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return json(413, { error: 'request too large' });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, { error: 'body must be JSON' });
  }
  // Only a valid request counts against the limits (and an invalid one never reaches the model).
  if (!parseBroadcastRequest(body).ok) return json(400, { error: 'invalid Broadcast request' });
  // Vercel sets x-real-ip to the caller's address; x-forwarded-for is the fallback.
  const ip = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const aiOn = process.env.BROADCAST_AI !== 'off';
  const busy = aiOn && !allowed(ip, Date.now());
  // With a signing key, every line comes back signed so the speech endpoint may voice it; a caller
  // over its limit gets unsigned lines, so signatures can't be collected for free.
  const secret = process.env.BROADCAST_SIGNING_KEY;
  const exp = expiryFor(Date.now());
  const sign = secret && !busy ? async (speaker: Speaker, line: string) => ({ sig: await signLine(secret, speaker, line, exp), exp }) : undefined;
  const result = await handleBroadcast(body, { generate: aiOn && !busy ? generate : null, timeoutMs: TIMEOUT_MS, isCapError, ...(sign ? { sign } : {}) });
  if (busy && result.status === 200 && 'lines' in result.body) return json(200, { ...result.body, reason: 'busy' });
  if (result.status === 200 && 'live' in result.body && !result.body.live && result.body.reason !== 'disabled') {
    // Logged server side only (never to the client): why the fallback aired.
    console.warn(`broadcast fallback: ${result.body.reason}`);
  }
  return json(result.status, result.body);
}
