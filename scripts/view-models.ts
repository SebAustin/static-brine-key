/**
 * Every generated vehicle body as the game draws it (its own paint, glass, lamps and wheels), from
 * three sides, on one sheet: the quick way to check a new model's measurements.
 *
 *   pnpm dev                              # in one terminal
 *   pnpm tsx scripts/view-models.ts       # writes test-results/models/fitted.jpg
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:5173';
const OUT = 'test-results/models';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1800, height: 1500 } });
page.on('pageerror', (error) => console.log('[error]', error.message));
page.on('console', (message) => ['error', 'warning'].includes(message.type()) && console.log('[page]', message.text()));
// A page on the dev server's origin, so the game's own modules can be imported.
await page.goto(`${BASE}/node_modules/three/LICENSE`);
await page.setContent('<body style="margin:0"><canvas id="c" width="1800" height="1500"></canvas></body>');
await page.addScriptTag({
  type: 'module',
  content: `
  try {
  const THREE = await import('${BASE}/node_modules/.vite/deps/three.js');
  const { loadGeneratedModels, GENERATED_BODIES } = await import('${BASE}/src/render/generated-models.ts');
  const { createCarModel } = await import('${BASE}/src/render/car-model.ts');
  const models = await loadGeneratedModels((message) => console.warn(message));
  const cars = [
    ...Object.keys(GENERATED_BODIES).map((type) => ({ type, colour: type === 'muscle' ? 'red' : type === 'van' ? 'white' : 'teal', owner: 'civilian' })),
    { type: 'cruiser', colour: 'black', owner: 'police' },
  ];
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setScissorTest(true);
  const views = [[9, 1.2, 0], [6, 3.2, 7], [-6, 3.2, -7], [0.01, 4, -9]];
  const W = 1800 / views.length, H = 1500 / cars.length;
  cars.forEach((car, row) => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#8fa3a8');
    scene.add(new THREE.HemisphereLight('#ffffff', '#59636b', 2.4));
    const sun = new THREE.DirectionalLight('#fff4dd', 2.2); sun.position.set(4, 8, 3); scene.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4a4f55' }));
    ground.position.y = -1.1; scene.add(ground);
    const model = createCarModel(car, models);
    scene.add(model.root);
    views.forEach((eye, column) => {
      const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 100);
      camera.position.set(...eye); camera.lookAt(0, 0, 0);
      renderer.setViewport(column * W, 1500 - (row + 1) * H, W, H);
      renderer.setScissor(column * W, 1500 - (row + 1) * H, W, H);
      renderer.render(scene, camera);
    });
  });
  window.done = true;
  } catch (error) { console.error(String(error && error.stack || error)); window.done = true; }
`,
});
await page.waitForFunction('window.done === true', null, { timeout: 60_000 });
await page.screenshot({ path: `${OUT}/fitted.jpg`, type: 'jpeg', quality: 90 });
console.log(`${OUT}/fitted.jpg`);
await browser.close();
