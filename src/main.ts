import './styles.css';
import { advanceClock } from './app/fixed-step';
import { combineInputs, readConnectedGamepads } from './input/gamepad';
import { createKeyboardInput } from './input/keyboard';
import { createWorldView } from './render/scene';
import { brineKey, createSimulation, initSimulation, newSave, type Snapshot, type Spawn } from './sim';
import { createHud } from './ui/hud';
import { createIslandMaps } from './ui/island-map';

declare global {
  interface Window {
    /** Read-only hook for browser smoke tests and debugging. */
    __static?: { readonly snapshot: () => Snapshot };
  }
}

function readSeed(): number {
  const fromUrl = Number(new URLSearchParams(window.location.search).get('seed'));
  return Number.isInteger(fromUrl) && fromUrl > 0 ? fromUrl : Math.floor(Math.random() * 2 ** 31);
}

function showFatal(error: unknown): void {
  console.error(error);
  const message = document.querySelector<HTMLElement>('#fatal');
  if (!message) return;
  message.hidden = false;
  message.textContent =
    'Static hit a problem and stopped. Please reload the page, or try a recent desktop Chrome, Firefox or Safari.';
}

/** Optional `?spawn=x,z,headingDegrees` start point, for testing and filming. Ignored if malformed. */
function readSpawn(): Spawn | undefined {
  const raw = new URLSearchParams(window.location.search).get('spawn');
  const parts = raw?.split(',').map(Number) ?? [];
  if (parts.length !== 3 || !parts.every(Number.isFinite)) return undefined;
  const [x, z, degrees] = parts as [number, number, number];
  return { position: { x, z }, heading: (degrees * Math.PI) / 180 };
}

async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  const minimap = document.querySelector<HTMLCanvasElement>('#minimap');
  const fullMap = document.querySelector<HTMLCanvasElement>('#full-map');
  if (!canvas || !minimap || !fullMap) throw new Error('Page markup is missing a canvas');

  await initSimulation();
  const layout = brineKey();
  const spawn = readSpawn();
  const sim = createSimulation({ seed: readSeed(), save: newSave(), layout, ...(spawn ? { spawn } : {}) });
  const view = createWorldView(canvas, layout);
  const hud = createHud(document.body);
  const maps = createIslandMaps(layout, minimap, fullMap);
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.code === 'KeyM' && !event.metaKey && !event.ctrlKey) maps.toggleFullMap();
    if (event.code === 'Escape' && maps.isFullMapOpen) maps.toggleFullMap();
  });
  const keyboard = createKeyboardInput(window);

  const fit = (): void => view.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', fit);
  fit();

  window.__static = Object.freeze({ snapshot: () => sim.snapshot() });

  let previous = sim.snapshot();
  let accumulator = 0;
  let lastTime = performance.now();

  const frame = (now: number): void => {
    try {
      runFrame(now);
      requestAnimationFrame(frame);
    } catch (error) {
      // Stop the loop visibly rather than freezing on a silent exception (e.g. a lost WebGL context).
      showFatal(error);
    }
  };

  const runFrame = (now: number): void => {
    const frameSeconds = (now - lastTime) / 1000;
    const step = advanceClock(accumulator, frameSeconds);
    lastTime = now;
    accumulator = step.accumulator;

    // Devices are polled only on frames that run a tick, so a key tap latched between frames is
    // consumed by a tick rather than cleared by a frame that runs none (high-refresh displays).
    // Every catch-up tick in a frame uses the same input.
    const input = step.ticks > 0 ? combineInputs([keyboard.read(), readConnectedGamepads(navigator)]) : null;
    for (let i = 0; i < step.ticks && input; i++) {
      previous = sim.snapshot();
      sim.tick(input);
    }

    const current = sim.snapshot();
    view.render(previous, current, step.alpha, frameSeconds);
    hud.update(current);
    maps.update(current);
  };
  requestAnimationFrame(frame);
}

start().catch(showFatal);
