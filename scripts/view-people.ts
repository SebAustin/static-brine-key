/**
 * Brine Key's people up close, front, side and back, standing and mid-stride: Rosa's outfits, a
 * police officer and a spread of pedestrians. The quick way to judge a change to the figures.
 *
 *   pnpm dev                              # in one terminal
 *   pnpm tsx scripts/view-people.ts       # writes test-results/people.jpg
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:5173';
mkdirSync('test-results', { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1800, height: 1200 } });
page.on('pageerror', (error) => console.log('[error]', error.message));
page.on('console', (message) => ['error', 'warning'].includes(message.type()) && console.log('[page]', message.text()));
await page.goto(`${BASE}/node_modules/three/LICENSE`);
await page.setContent('<body style="margin:0"><canvas id="c" width="1800" height="1200"></canvas></body>');
await page.addScriptTag({
  type: 'module',
  content: `
  try {
  const THREE = await import('${BASE}/node_modules/.vite/deps/three.js');
  const { createCharacter, gaitPose } = await import('${BASE}/src/render/character-rig.ts');
  const { OUTFIT_LOOKS } = await import('${BASE}/src/render/protagonist-model.ts');
  const { lookFor } = await import('${BASE}/src/render/pedestrian-view.ts');
  const looks = [...Object.values(OUTFIT_LOOKS), ...[1, 3, 5, 11, 17].map((id) => lookFor(id))];
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setScissorTest(true);
  const rows = [
    { yaw: 0, stride: null }, { yaw: Math.PI / 2, stride: 1.4 }, { yaw: Math.PI, stride: null },
  ];
  rows.forEach((row, r) => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#8fa3a8');
    scene.add(new THREE.HemisphereLight('#ffffff', '#59636b', 2.4));
    const sun = new THREE.DirectionalLight('#fff4dd', 2.2); sun.position.set(3, 6, 5); scene.add(sun);
    looks.forEach((look, i) => {
      const figure = createCharacter(look);
      figure.pose(row.stride ? gaitPose(Math.PI / 2, row.stride) : gaitPose(0, 0));
      figure.root.position.x = (i - (looks.length - 1) / 2) * 1.05;
      figure.root.rotation.y = row.yaw;
      scene.add(figure.root);
    });
    const camera = new THREE.PerspectiveCamera(20, 1800 / 400, 0.1, 100);
    camera.position.set(0, 1.0, 8.2); camera.lookAt(0, 0.98, 0);
    renderer.setViewport(0, 1200 - (r + 1) * 400, 1800, 400);
    renderer.setScissor(0, 1200 - (r + 1) * 400, 1800, 400);
    renderer.render(scene, camera);
  });
  window.done = true;
  } catch (error) { console.error(String(error && error.stack || error)); window.done = true; }
`,
});
await page.waitForFunction('window.done === true', null, { timeout: 60_000 });
await page.screenshot({ path: 'test-results/people.jpg', type: 'jpeg', quality: 90 });
console.log('test-results/people.jpg');
await browser.close();
