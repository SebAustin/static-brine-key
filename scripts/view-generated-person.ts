/**
 * A generated person beside the code-built figure of the same Look: front, walking, running and
 * from behind. Also prints the ground speed each moving clip's planted foot implies, which is what
 * CLIP_SPEED in generated-people.ts should say.
 *
 *   pnpm dev                                        # in one terminal
 *   pnpm tsx scripts/view-generated-person.ts       # writes test-results/generated-person.jpg
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:5173';
mkdirSync('test-results', { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', (error) => console.log('[error]', error.message));
page.on('console', (message) => console.log('[page]', message.text()));
await page.goto(`${BASE}/node_modules/three/LICENSE`);
await page.setContent('<body style="margin:0"><canvas id="c" width="1600" height="900"></canvas></body>');
await page.addScriptTag({
  type: 'module',
  content: `
  try {
  const THREE = await import('${BASE}/node_modules/.vite/deps/three.js');
  const { codeBuiltModels } = await import('${BASE}/src/render/models.ts');
  const { loadGeneratedPeople, GENERATED_PEOPLE } = await import('${BASE}/src/render/generated-people.ts');
  const models = await loadGeneratedPeople(codeBuiltModels);
  const which = Number(new URLSearchParams('${process.argv[3] ?? ''}').get('person') ?? 0);
  const look = GENERATED_PEOPLE[which].looks[0];
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#8fa3a8');
  scene.add(new THREE.HemisphereLight('#ffffff', '#59636b', 2.4));
  const sun = new THREE.DirectionalLight('#fff4dd', 2.2); sun.position.set(3, 6, 5); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 10), new THREE.MeshStandardMaterial({ color: '#6f7d80' }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  // yaw, speed, seconds of movement before the picture
  const shots = [[0, 0, 0.5], [Math.PI / 2, 1.4, 1.3], [Math.PI / 2, 5, 1.12], [Math.PI, 0, 0.5], [0.6, 1.4, 2.1]];
  shots.forEach(([yaw, speed, seconds], i) => {
    [codeBuiltModels, models].forEach((source, s) => {
      const person = source.person(look);
      for (let t = 0; t < seconds; t += 1 / 60) person.move({ speed, seconds: 1 / 60 });
      person.root.position.x = (i - (shots.length - 1) / 2) * 2.6 + (s - 0.5) * 1.0;
      person.root.rotation.y = yaw;
      scene.add(person.root);
    });
  });
  const camera = new THREE.PerspectiveCamera(20, 1600 / 900, 0.1, 100);
  camera.position.set(0, 1.25, 21); camera.lookAt(0, 0.95, 0);
  renderer.render(scene, camera);

  // Ground speed each clip implies: how fast the planted foot travels backwards under the hips.
  const { GLTFLoader } = await import('${BASE}/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().loadAsync(GENERATED_PEOPLE[which].url);
  for (const clip of gltf.animations) {
    const mixer = new THREE.AnimationMixer(gltf.scene);
    mixer.clipAction(clip).play();
    const foot = gltf.scene.getObjectByName('LeftFoot'); const hips = gltf.scene.getObjectByName('Hips');
    const at = new THREE.Vector3(); const hip = new THREE.Vector3(); const samples = [];
    const step = clip.duration / 240;
    for (let n = 0; n <= 240; n++) {
      mixer.setTime(n * step); gltf.scene.updateMatrixWorld(true);
      foot.getWorldPosition(at); hips.getWorldPosition(hip);
      samples.push({ y: at.y, z: at.z - hip.z });
    }
    const low = Math.min(...samples.map((v) => v.y));
    const planted = [];
    for (let n = 1; n < samples.length; n++) if (samples[n].y < low + 0.02 && samples[n - 1].y < low + 0.02) planted.push((samples[n - 1].z - samples[n].z) / step);
    planted.sort((a, b) => a - b);
    const reach = Math.max(...samples.map((v) => v.z)) - Math.min(...samples.map((v) => v.z));
    console.log(clip.name, 'duration', clip.duration.toFixed(2), 'foot reach', reach.toFixed(2), 'planted foot speed (median)', (planted[Math.floor(planted.length / 2)] ?? 0).toFixed(2));
  }
  window.done = true;
  } catch (error) { console.error(String(error && error.stack || error)); window.done = true; }
`,
});
await page.waitForFunction('window.done === true', null, { timeout: 60_000 });
await page.screenshot({ path: 'test-results/generated-person.jpg', type: 'jpeg', quality: 90 });
console.log('test-results/generated-person.jpg');
await browser.close();
