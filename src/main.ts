import './styles.css';
import { advanceClock } from './app/fixed-step';
import { combineInputs, readConnectedGamepads } from './input/gamepad';
import { createKeyboardInput } from './input/keyboard';
import { createWorldView } from './render/scene';
import { createSimulation, initSimulation, newSave, testGroundLayout, type Snapshot } from './sim';
import { createHud } from './ui/hud';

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

async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  const hudRoot = document.querySelector<HTMLElement>('#hud');
  if (!canvas || !hudRoot) throw new Error('Page markup is missing #game or #hud');

  await initSimulation();
  const layout = testGroundLayout();
  const sim = createSimulation({ seed: readSeed(), save: newSave(), layout });
  const view = createWorldView(canvas, layout);
  const hud = createHud(hudRoot);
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

    // Devices are polled once per frame; every catch-up tick in this frame uses the same input.
    const input = combineInputs([keyboard.read(), readConnectedGamepads(navigator)]);
    for (let i = 0; i < step.ticks; i++) {
      previous = sim.snapshot();
      sim.tick(input);
    }

    const current = sim.snapshot();
    view.render(previous, current, step.alpha, frameSeconds);
    hud.update(current);
  };
  requestAnimationFrame(frame);
}

start().catch(showFatal);
