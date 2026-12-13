/**
 * Every generated person the game ships, in a line: standing, walking and running.
 *
 *   pnpm dev                                      # in one terminal
 *   pnpm tsx scripts/view-generated-cast.ts       # writes test-results/generated-cast.jpg
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:5173';
mkdirSync('test-results', { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1800, height: 1200 } });
page.on('pageerror', (error) => console.log('[error]', error.message));
page.on('console', (message) => console.log('[page]', message.text()));
await page.goto(`${BASE}/node_modules/three/LICENSE`);
await page.setContent('<body style="margin:0"><canvas id="c" width="1800" height="1200"></canvas></body>');
await page.addScriptTag({
  type: 'module',
  content: `
  try {
  const THREE = await import('${BASE}/node_modules/.vite/deps/three.js');
  const { codeBuiltModels } = await import('${BASE}/src/render/models.ts');
  const { loadGeneratedPeople, GENERATED_PEOPLE } = await import('${BASE}/src/render/generated-people.ts');
  const models = await loadGeneratedPeople(codeBuiltModels, (message) => console.log(message));
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setScissorTest(true);
  // yaw, speed, seconds of movement before the picture
  const rows = [[0, 0, 0.5], [Math.PI / 2, 1.4, 1.3], [0.7, 5, 1.12]];
  rows.forEach(([yaw, speed, seconds], r) => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#8fa3a8');
    scene.add(new THREE.HemisphereLight('#ffffff', '#59636b', 2.4));
    const sun = new THREE.DirectionalLight('#fff4dd', 2.2); sun.position.set(3, 6, 5); scene.add(sun);
    GENERATED_PEOPLE.forEach((entry, i) => {
      const person = models.person(entry.looks[0]);
      for (let t = 0; t < seconds; t += 1 / 60) person.move({ speed, seconds: 1 / 60 });
      person.root.position.x = (i - (GENERATED_PEOPLE.length - 1) / 2) * 1.15;
      person.root.rotation.y = yaw;
      scene.add(person.root);
    });
    const camera = new THREE.PerspectiveCamera(20, 1800 / 400, 0.1, 100);
    camera.position.set(0, 1.0, 8.6); camera.lookAt(0, 0.98, 0);
    renderer.setViewport(0, 1200 - (r + 1) * 400, 1800, 400);
    renderer.setScissor(0, 1200 - (r + 1) * 400, 1800, 400);
    renderer.render(scene, camera);
  });
  window.done = true;
  } catch (error) { console.error(String(error && error.stack || error)); window.done = true; }
`,
});
await page.waitForFunction('window.done === true', null, { timeout: 60_000 });
await page.screenshot({ path: 'test-results/generated-cast.jpg', type: 'jpeg', quality: 90 });
console.log('test-results/generated-cast.jpg');
await browser.close();
