/**
 * Records a clip for every fixed line in `src/voice/script.ts` through the Vercel AI Gateway
 * (ElevenLabs Flash v2.5, the same voices as live speech) into `public/voice/`, with a manifest the
 * game reads. Clips that already exist are kept, so re-running only records new or changed lines.
 * The Gateway's free tier allows 5 speech requests a minute, so lines are spaced out.
 *
 *   vercel env pull .env.local && pnpm voice:record
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { generateSpeech } from 'ai';
import { SPEECH_MODEL, VOICE_IDS, lineKey } from '../src/broadcast/voices';
import { ALL_FIXED_LINES } from '../src/voice/script';

const DIR = 'public/voice';
mkdirSync(DIR, { recursive: true });
const manifestPath = `${DIR}/manifest.json`;
const SPACING_MS = 13_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The manifest lists exactly the current fixed lines; clips for lines no longer in the script are
// left on disk but no longer listed.
const manifest: Record<string, { speaker: string; text: string }> = {};
const save = () => writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
let recorded = 0;
for (const line of ALL_FIXED_LINES) {
  const key = lineKey(line.speaker, line.text);
  const file = `${DIR}/${key}.mp3`;
  if (!existsSync(file)) {
    if (recorded > 0) await sleep(SPACING_MS);
    const { audio } = await generateSpeech({ model: SPEECH_MODEL, text: line.text, voice: VOICE_IDS[line.speaker], maxRetries: 0 });
    writeFileSync(file, audio.uint8Array);
    recorded++;
    console.log(`${key}  ${line.text.slice(0, 60)}`);
  }
  manifest[key] = { speaker: line.speaker, text: line.text };
  save();
}
save();
console.log(`${recorded} recorded, ${ALL_FIXED_LINES.length} clips in ${DIR}`);
