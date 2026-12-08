/**
 * Hear the island without driving to it: records ten seconds of the ambient sound bed in each
 * District, and in a squall, and reports how loud each recording is.
 *
 *   pnpm build && pnpm preview     # in one terminal
 *   pnpm listen                    # in another; recordings go to test-results/listen/*.webm
 *
 * Open the .webm files in a browser or a media player. The numbers show that a place is audible and
 * not distorted (RMS around 0.02 to 0.1 of full scale, peak under 1); only ears can say whether it
 * sounds right. Music and voices are off, so the recording is the ambience alone.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const BASE = args.includes('--url') ? args[args.indexOf('--url') + 1]! : 'http://localhost:4173';
const OUT = 'test-results/listen';
const SECONDS = 10;

const PLACES: readonly { name: string; query: string; onFoot: boolean }[] = [
  { name: 'motel-strip-on-foot', query: 'spawn=-200,4.5,90&weather=clear', onFoot: true },
  { name: 'motel-strip-in-the-car', query: 'spawn=-200,4.5,90&weather=clear', onFoot: false },
  { name: 'marina-on-foot', query: 'spawn=-471.75,-50,0&weather=clear', onFoot: true },
  { name: 'causeway-on-foot', query: 'spawn=400,-92,90&weather=clear', onFoot: true },
  { name: 'backroads-on-foot', query: 'spawn=418,100,0&weather=clear', onFoot: true },
  { name: 'squall-on-foot', query: 'spawn=-200,4.5,90&weather=squall', onFoot: true },
  { name: 'squall-in-the-car', query: 'spawn=-200,4.5,90&weather=squall', onFoot: false },
];

// Everything the page sends to the speakers is also sent to a recorder and a level meter.
const TAP = `(() => {
  const connect = AudioNode.prototype.connect;
  window.__taps = [];
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode) {
      const ctx = this.context;
      if (!ctx.__tap) {
        ctx.__tap = { stream: ctx.createMediaStreamDestination(), meter: new AnalyserNode(ctx, { fftSize: 32768 }) };
        window.__taps.push(ctx.__tap);
      }
      connect.call(this, ctx.__tap.stream);
      connect.call(this, ctx.__tap.meter);
    }
    return connect.call(this, to, ...rest);
  };
})()`;

const RECORD = `(async () => {
  const tap = window.__taps[0];
  if (!tap) return null;
  const recorder = new MediaRecorder(tap.stream.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 });
  const chunks = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);
  const stopped = new Promise((done) => (recorder.onstop = done));
  recorder.start();
  let peak = 0, sum = 0, count = 0;
  const data = new Float32Array(tap.meter.fftSize);
  const until = performance.now() + ${SECONDS * 1000};
  while (performance.now() < until) {
    await new Promise((r) => setTimeout(r, 500));
    tap.meter.getFloatTimeDomainData(data);
    for (const v of data) { peak = Math.max(peak, Math.abs(v)); sum += v * v; count++; }
  }
  recorder.stop();
  await stopped;
  const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { base64: btoa(binary), rms: Math.sqrt(sum / count), peak, mix: window.__static.ambience(), mode: window.__static.snapshot().protagonist.mode };
})()`;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
console.log('place                     mode      RMS    peak   loudest voices');
for (const place of PLACES) {
  const page = await browser.newPage();
  await page.addInitScript(TAP);
  await page.goto(`${BASE}/?${place.query}&seed=7&ai=off&music=off&broadcasts=off`);
  await page.waitForFunction('(window.__static?.snapshot().tick ?? 0) > 30', null, { timeout: 120_000 });
  // A key pressed in the first moments of a Night is not always taken: give it a second and a half.
  await page.waitForTimeout(1500);
  // The first key press lets the browser start audio; E also gets her out of the car.
  await page.keyboard.press(place.onFoot ? 'KeyE' : 'ArrowLeft');
  // Let the levels glide to where the mix wants them before recording.
  await page.waitForTimeout(4000);
  const result = (await page.evaluate(RECORD)) as { base64: string; rms: number; peak: number; mix: Record<string, number> | null; mode: string } | null;
  if (!result) {
    console.log(`${place.name.padEnd(25)} no audio started`);
  } else {
    writeFileSync(`${OUT}/${place.name}.webm`, Buffer.from(result.base64, 'base64'));
    const voices = Object.entries(result.mix ?? {})
      .filter(([voice, level]) => voice !== 'muffle' && level > 0.15)
      .sort((a, b) => b[1] - a[1])
      .map(([voice, level]) => `${voice} ${level.toFixed(2)}`)
      .join(', ');
    console.log(`${place.name.padEnd(25)} ${result.mode.padEnd(9)} ${result.rms.toFixed(3)}  ${result.peak.toFixed(2)}   ${voices}`);
  }
  await page.close();
}
await browser.close();
console.log(`\nRecordings: ${OUT}/*.webm`);
