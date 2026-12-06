import type { Speaker } from './lines.js';

/**
 * Who sounds like what. Each speaker has a distinct ElevenLabs preset voice, used both for live
 * speech (through the AI Gateway) and for the pre-recorded clips (ASSETS.md).
 */
export const SPEECH_MODEL = 'elevenlabs/eleven-flash-v2.5';

export const VOICE_IDS: Readonly<Record<Speaker, string>> = {
  /** Brian: deep and smooth, a late-night DJ. */
  dex: 'nPczCjzI2devNBz1zQrb',
  /** Matilda: warm, a morning news anchor. */
  anchor: 'XrExE9yKIg1WjnnlVkGX',
  /** Liam: brisk, out on the street. */
  reporter: 'TX3LPaxmHKxFdv7VOQHJ',
  /** Laura: Rosa. */
  rosa: 'FGY2WhTYpPnrIDTdsKH5',
};

/**
 * A short, stable key for a spoken line (FNV-1a over speaker and text): names its clip file and
 * keys the speech cache, in the browser and on the server alike.
 */
export function lineKey(speaker: Speaker, text: string): string {
  let hash = 0x811c9dc5;
  for (const char of `${speaker}\n${text}`) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${speaker}-${hash.toString(16).padStart(8, '0')}`;
}
