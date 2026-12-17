/**
 * The realistic bodies as the game draws them, under the faceted ones they replace: the quick way
 * to judge a realistic body's fit and paint tint. Pass `all=1` after the URL for every type.
 *
 *   pnpm dev                                   # in one terminal
 *   pnpm tsx scripts/view-realistic-car.ts [url] [all=1]    # writes test-results/models/realistic.jpg
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:5173';
const OUT = 'test-results/models';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1800, height: 1600 } });
page.on('pageerror', (error) => console.log('[error]', error.message));
page.on('console', (message) => ['error', 'warning', 'log'].includes(message.type()) && console.log('[page]', message.text()));
await page.goto(`${BASE}/node_modules/three/LICENSE`);
await page.setContent('<body style="margin:0"><canvas id="c" width="1800" height="1600"></canvas></body>');
await page.addScriptTag({
  type: 'module',
  content: `
  try {
  const THREE = await import('${BASE}/node_modules/.vite/deps/three.js');
  const { loadGeneratedModels } = await import('${BASE}/src/render/generated-models.ts');
  const { createCarModel } = await import('${BASE}/src/render/car-model.ts');
  const faceted = await loadGeneratedModels((m) => console.warn(m), undefined, undefined, {});
  const realistic = await loadGeneratedModels((m) => console.warn(m));
  const pick = new URLSearchParams('${process.argv[3] ?? ''}');
  const cars = pick.get('all') ? [
    ['hatchback', faceted, 'teal', 'civilian'], ['hatchback', realistic, 'teal', 'civilian'],
    ['muscle', faceted, 'red', 'civilian'], ['muscle', realistic, 'red', 'civilian'],
    ['van', faceted, 'white', 'civilian'], ['van', realistic, 'yellow', 'civilian'],
    ['cruiser', faceted, 'black', 'police'], ['cruiser', realistic, 'black', 'police'],
  ] : [
    ['hatchback', faceted, 'teal', 'civilian'], ['hatchback', realistic, 'teal', 'civilian'], ['hatchback', realistic, 'red', 'civilian'], ['hatchback', realistic, 'white', 'civilian'], ['hatchback', realistic, 'black', 'civilian'],
  ];
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setScissorTest(true);
  const views = [[9, 1.2, 0], [6, 3.2, 7], [-6, 3.2, -7], [0.01, 4, -9]];
  const W = 1800 / views.length, H = 1600 / cars.length;
  cars.forEach(([type, models, colour, owner], row) => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#8fa3a8');
    scene.add(new THREE.HemisphereLight('#ffffff', '#59636b', 2.4));
    const sun = new THREE.DirectionalLight('#fff4dd', 2.2); sun.position.set(4, 8, 3); scene.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4a4f55' }));
    ground.position.y = -1.1; scene.add(ground);
    const model = createCarModel({ type, colour, owner }, models);
    scene.add(model.root);
    views.forEach((eye, column) => {
      const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 100);
      camera.position.set(...eye); camera.lookAt(0, 0, 0);
      renderer.setViewport(column * W, 1600 - (row + 1) * H, W, H);
      renderer.setScissor(column * W, 1600 - (row + 1) * H, W, H);
      renderer.render(scene, camera);
    });
  });
  window.done = true;
  } catch (error) { console.error(String(error && error.stack || error)); window.done = true; }
`,
});
await page.waitForFunction('window.done === true', null, { timeout: 60_000 });
await page.screenshot({ path: `${OUT}/realistic.jpg`, type: 'jpeg', quality: 90 });
console.log(`${OUT}/realistic.jpg`);
await browser.close();
