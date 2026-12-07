/**
 * The performance report: how the game runs on this machine, District by District, at peak Heat.
 *
 *   pnpm build && pnpm preview     # in one terminal
 *   pnpm perf                      # in another (or: pnpm perf --url https://static-brine-key.vercel.app)
 *
 * For each browser engine available to Playwright it opens a 1920×1080 window (pixel ratio 1),
 * starts a Night in each District with the police alerted at full Heat, lets the chase build for
 * a few seconds, then samples five seconds of frames. Chromium runs on the GPU (Metal on macOS);
 * WebKit is the engine inside Safari; Firefox is Playwright's build of it. It also measures what is downloaded before the first frame.
 */
import { chromium, firefox, webkit, type Browser, type BrowserType } from '@playwright/test';

const args = process.argv.slice(2);
const urlFlag = args.indexOf('--url');
const BASE = urlFlag >= 0 ? args[urlFlag + 1]! : 'http://localhost:4173';
const SAMPLE_MS = 5000;
const SETTLE_MS = 4000;

/** One spawn per District, on a street (the island's own spawn points). */
const DISTRICTS = [
  { name: 'Marina', spawn: '-471.75,-50,0' },
  { name: 'Motel Strip', spawn: '-200,4.5,90' },
  { name: 'Causeway', spawn: '400,-92,90' },
  { name: 'Backroads', spawn: '418,100,0' },
] as const;

const ENGINES: readonly { name: string; type: BrowserType; launch: Parameters<BrowserType['launch']>[0] }[] = [
  { name: 'Chromium (GPU)', type: chromium, launch: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] } },
  { name: 'WebKit', type: webkit, launch: {} },
  { name: 'Firefox', type: firefox, launch: {} },
];

const percentile = (values: readonly number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
};
const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
const ms = (v: number): string => v.toFixed(1);

interface Row {
  district: string;
  fps: number;
  frameMean: number;
  frameP95: number;
  workMean: number;
  workP95: number;
  calls: number;
  triangles: number;
  police: number;
  vehicles: number;
  /** Heat level at the end of the sample, and whether she was arrested during it: a lapsed chase is flagged. */
  heatLevel: number;
  arrests: number;
  renderer: string;
}

interface Load {
  /** Device pixels per CSS pixel. */
  readonly scale: number;
  readonly quality: 'low' | 'medium' | 'high';
}
const STANDARD: Load = { scale: 1, quality: 'medium' };
/** Four times the pixels of 1080p at the highest quality: headroom for weaker GPUs. */
const STRESS: Load = { scale: 2, quality: 'high' };

async function measureDistrict(browser: Browser, district: (typeof DISTRICTS)[number], load: Load = STANDARD): Promise<Row> {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: load.scale });
  await page.addInitScript(`localStorage.setItem('static.settings', JSON.stringify({ quality: '${load.quality}' }))`);
  await page.goto(`${BASE}/?spawn=${district.spawn}&heat=100&seed=7&ai=off&music=off&broadcasts=off`);
  await page.waitForFunction('(window.__static?.snapshot().tick ?? 0) > 30', null, { timeout: 120_000 });
  await page.waitForTimeout(SETTLE_MS);
  // Sent as text: the script runner renames functions as it compiles, which would break in the page.
  const result = (await page.evaluate(`(async () => {
    const sampleMs = ${SAMPLE_MS};
    const intervals = [];
    let last = performance.now();
    await new Promise((resolve) => {
      const start = last;
      const step = (now) => {
        intervals.push(now - last);
        last = now;
        if (now - start < sampleMs) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
    const hook = window.__static;
    const snap = hook.snapshot();
    const me = snap.protagonist.position;
    const isNear = (p) => Math.hypot(p.x - me.x, p.z - me.z) < 260;
    const near = snap.vehicles.filter((v) => isNear(v.position));
    const cruisers = new Set(snap.police.map((p) => p.vehicleId));
    const gl = document.querySelector('#game').getContext('webgl2') || document.querySelector('#game').getContext('webgl');
    const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const measured = intervals.slice(1);
    return {
      intervals: measured,
      work: hook.frameWork().slice(-measured.length),
      stats: hook.stats(),
      police: near.filter((v) => cruisers.has(v.id)).length,
      vehicles: near.length,
      heatLevel: snap.heat.level,
      arrests: snap.stats.arrests,
      renderer: info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown',
    };
  })()`)) as {
    intervals: number[];
    work: number[];
    stats: { calls: number; triangles: number };
    police: number;
    vehicles: number;
    heatLevel: number;
    arrests: number;
    renderer: string;
  };
  await page.close();
  return {
    district: district.name,
    fps: 1000 / mean(result.intervals),
    frameMean: mean(result.intervals),
    frameP95: percentile(result.intervals, 95),
    workMean: mean(result.work),
    workP95: percentile(result.work, 95),
    calls: result.stats.calls,
    triangles: result.stats.triangles,
    police: result.police,
    vehicles: result.vehicles,
    heatLevel: result.heatLevel,
    arrests: result.arrests,
    renderer: result.renderer,
  };
}

/** A row is only valid if the chase was on the whole time: full Heat and no arrest. */
const chaseNote = (r: Row): string => (r.heatLevel === 5 && r.arrests === 0 ? '' : ` ⚠ chase lapsed (Heat ${r.heatLevel}, arrests ${r.arrests})`);

/** Bytes transferred (compressed, as sent) from opening the page to the Night's first frames. */
async function measureDownload(browser: Browser): Promise<{ bytes: number; audioBeforePlay: number; files: number }> {
  const page = await browser.newPage();
  const requests: Promise<{ size: number; url: string }>[] = [];
  page.on('requestfinished', (request) =>
    requests.push(request.sizes().then((sizes) => ({ size: sizes.responseBodySize + sizes.responseHeadersSize, url: request.url() }))),
  );
  await page.goto(`${BASE}/?seed=7&ai=off`);
  await page.waitForFunction('(window.__static?.snapshot().tick ?? 0) > 30', null, { timeout: 120_000 });
  await page.waitForTimeout(1000);
  const done = await Promise.all(requests);
  await page.close();
  return {
    bytes: done.reduce((sum, r) => sum + r.size, 0),
    audioBeforePlay: done.filter((r) => /\/voice\/|\.mp3$|\.ogg$/.test(r.url)).length,
    files: done.length,
  };
}

const lines: string[] = [];
const out = (line = '') => {
  lines.push(line);
  console.log(line);
};

out(`Performance report · ${BASE} · ${new Date().toISOString().slice(0, 10)}`);
out(`1920×1080 at pixel ratio 1, default (Medium) quality, peak Heat (?heat=100), ${SAMPLE_MS / 1000} s sampled after ${SETTLE_MS / 1000} s.`);
out('fps is capped by the display refresh; CPU work is the game\'s own code per frame (GPU time is not included).');
for (const engine of ENGINES) {
  let browser: Browser;
  try {
    browser = await engine.type.launch(engine.launch);
  } catch (error) {
    out(`\n${engine.name}: not available (${(error as Error).message.split('\n')[0]})`);
    continue;
  }
  out(`\n### ${engine.name} ${browser.version()}`);
  out('| District | fps | frame mean / p95 (ms) | CPU work mean / p95 (ms) | draw calls | triangles | police near | vehicles near |');
  out('|---|---|---|---|---|---|---|---|');
  let renderer = '';
  for (const district of DISTRICTS) {
    const r = await measureDistrict(browser, district);
    renderer = r.renderer;
    out(`| ${r.district} | ${r.fps.toFixed(0)} | ${ms(r.frameMean)} / ${ms(r.frameP95)} | ${ms(r.workMean)} / ${ms(r.workP95)} | ${r.calls} | ${(r.triangles / 1000).toFixed(0)}k | ${r.police} | ${r.vehicles} |${chaseNote(r)}`);
  }
  out(`Renderer: ${renderer}`);
  if (engine.type === chromium) {
    const stress = await measureDistrict(browser, DISTRICTS[1], STRESS);
    out(`\nStress (Motel Strip, High quality, pixel ratio 2: 3840×2160 pixels): ${stress.fps.toFixed(0)} fps, frame ${ms(stress.frameMean)} / ${ms(stress.frameP95)} ms, our work ${ms(stress.workMean)} / ${ms(stress.workP95)} ms, ${stress.calls} draw calls.`);
    const download = await measureDownload(browser);
    out(`\nBefore the first frame: ${(download.bytes / 1_000_000).toFixed(2)} MB transferred in ${download.files} files; audio files fetched before play: ${download.audioBeforePlay}.`);
  }
  await browser.close();
}
