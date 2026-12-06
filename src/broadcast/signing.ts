import type { Speaker } from './lines.js';

/**
 * Lines the Broadcast endpoint approved carry an HMAC signature, and the speech endpoint voices
 * only signed lines: nobody can use it to speak text of their own. Web Crypto, so it runs on any
 * runtime; the key lives only in the server's environment.
 */
const encoder = new TextEncoder();

async function key(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

const toBase64Url = (bytes: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Signatures last a day, from the start of the hour they were made in. */
const VALID_SECONDS = 24 * 60 * 60;
const HOUR = 60 * 60;

/**
 * When a signature made now expires (seconds). Rounded to the hour so the same line signed within
 * the hour gets the same URL, and the CDN can serve it again.
 */
export const expiryFor = (nowMs: number): number => Math.floor(nowMs / 1000 / HOUR) * HOUR + VALID_SECONDS;

export async function signLine(secret: string, speaker: Speaker, text: string, exp: number): Promise<string> {
  const signature = await crypto.subtle.sign('HMAC', await key(secret), encoder.encode(`${speaker}\n${text}\n${exp}`));
  return toBase64Url(signature);
}

/** Constant-time comparison against a fresh signature; an expired one never verifies. */
export async function verifyLine(secret: string, speaker: Speaker, text: string, exp: number, sig: string, nowMs: number): Promise<boolean> {
  if (!Number.isInteger(exp) || exp * 1000 <= nowMs) return false;
  const expected = await signLine(secret, speaker, text, exp);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}
