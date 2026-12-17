import './styles.css';
import { advanceClock } from './app/fixed-step';
import { clearSave, loadSave, storeSave } from './app/save-store';
import { ambienceWanted, hasChosenQuality, loadSettings, startingQuality, storeSettings, withUrlOverrides, type Settings } from './app/settings';
import { tuneIn } from './app/station';
import { ambientMix, shoreDistance, type AmbientMix } from './audio/ambient-mix';
import { createAmbience } from './audio/ambience';
import { mixer } from './audio/mixer';
import { createVoice } from './audio/voice';
import { lineItem, narrate } from './ui/narration';
import { INTRO } from './voice/script';
import { requestBroadcast, toWire } from './broadcast/client';
import type { BroadcastResponse } from './broadcast/lines';
import type { UndertowTrigger, WireIncident } from './broadcast/request';
import { combineInputs, connectedPads, padHolds, readConnectedGamepads } from './input/gamepad';
import type { Action } from './input/bindings';
import { decide, keyIntent, PAD_INTENTS, padIntent, type Intent, type NightScreen } from './app/night-controls';
import { createKeyboardInput } from './input/keyboard';
import { createWorldView, type FrameStats } from './render/scene';
import { codeBuiltModels, type ModelSource } from './render/models';
import {
  brineKey,
  WEATHER_KINDS,
  type WeatherKind,
  districtAt,
  buyUpgrade,
  createSimulation,
  initSimulation,
  LAST_NIGHT,
  newSave,
  nightLayout,
  nightsLeft,
  repay,
  settle,
  unlocksFor,
  type NightSummary,
  type Save,
  type Snapshot,
  type Spawn,
  type UpgradeKind,
} from './sim';
import { moneyLabel } from './ui/heat-meter';
import { createHud } from './ui/hud';
import { createIslandMaps } from './ui/island-map';
import { debtLabel, repayable, summaryRows, upgradeOffer } from './ui/night-panel';
import { trapTab } from './ui/focus';
import { createSettingsScreen } from './ui/settings-screen';

declare global {
  interface Window {
    /** Hook for browser smoke tests and debugging: read the world, or jump to dawn. */
    __static?: {
      readonly snapshot: () => Snapshot;
      readonly dawn: () => void;
      /** Cue an Undertow segment as if a milestone had just happened. */
      readonly cue: (trigger: UndertowTrigger) => void;
      /** What the last frame cost and what the GPU holds: the settings tests compare qualities, the leak test watches memory. */
      readonly stats: () => FrameStats;
      /** Milliseconds each recent frame's own work took (simulation, scene, HUD), newest last. */
      readonly frameWork: () => readonly number[];
      /** The ambient mix being played, or null with `?ambience=off`. */
      readonly ambience: () => AmbientMix | null;
      readonly paused: () => boolean;
    };
  }
}

/** Frames of work timing kept for the performance report (10 s at 120 fps). */
const FRAME_SAMPLES = 1200;

/** Set before reloading into the next Night, so it starts without the title screen. */
const AUTOSTART = 'static.autostart';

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

/** Optional `?heat=0..100` on test and filming runs: start the Night at that Heat, police alerted. */
function readHeat(): { startingHeat?: number } {
  const raw = new URLSearchParams(window.location.search).get('heat')?.trim() ?? '';
  const value = raw === '' ? Number.NaN : Number(raw);
  return Number.isFinite(value) && value > 0 ? { startingHeat: Math.min(100, value) } : {};
}

/** Optional `?weather=clear|haze|squall`: this Weather instead of the seed's, for tests and filming. */
function readWeather(): { weather?: WeatherKind } {
  const raw = new URLSearchParams(window.location.search).get('weather');
  const kind = WEATHER_KINDS.find((k) => k === raw);
  return kind ? { weather: kind } : {};
}

/** Optional `?grade=0..1`: hold the colour grade at that point of the Night, for screenshots and filming. */
function readGrade(): { gradeAt?: number } {
  const raw = new URLSearchParams(window.location.search).get('grade')?.trim() ?? '';
  const value = raw === '' ? Number.NaN : Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 1 ? { gradeAt: value } : {};
}

/**
 * The player's settings as chosen (`chosen`, what the settings screen shows and edits) and as in
 * force this visit (`settings`: Broadcasts and music overridable from the URL). Both live in
 * memory, so the game keeps every change even when the browser won't store it (private mode).
 */
/** The name of whatever draws WebGL here ('' if it won't say), read from a throwaway context. */
function rendererName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    // Firefox names the renderer outright (and warns if asked the old way); Chromium and Safari
    // answer with a generic name, and only say more through the debug extension.
    const plain = gl ? String(gl.getParameter(gl.RENDERER) ?? '') : '';
    const generic = plain === '' || /^(webkit webgl|mozilla)$/i.test(plain);
    const info = generic ? gl?.getExtension('WEBGL_debug_renderer_info') : null;
    const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : plain;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return '';
  }
}

let chosen: Settings = loadSettings(localStorage);
// A first visit without a GPU starts on Low; the player's own choice always wins after that.
if (!hasChosenQuality(localStorage)) chosen = { ...chosen, quality: startingQuality(rendererName()) };
let settings: Settings = withUrlOverrides(chosen, window.location.search);
mixer.set(settings.volume);

/** Hooks a running Night registers so a settings change reaches it at once. */
const nightHooks: { applyQuality?: ((s: Settings) => void) | undefined } = {};

/** Store a settings change and apply it everywhere: volumes, bindings and graphics at once. */
function saveSettings(next: Settings): void {
  chosen = next;
  storeSettings(localStorage, next);
  settings = withUrlOverrides(next, window.location.search);
  mixer.set(settings.volume);
  nightHooks.applyQuality?.(settings);
}

const settingsScreen = createSettingsScreen(document, {
  load: () => chosen,
  save: saveSettings,
  pads: () => connectedPads(navigator),
});

/** `?ai=off`: never call the Broadcast endpoint (pre-written lines only), for tests and offline play. */
const aiDisabled = new URLSearchParams(window.location.search).get('ai') === 'off';


/** One voice for the page: the Dawn News, the intro, and the station during a Night. */
const voice = createVoice();
// Browsers allow audio only after the player does something: unlock the voice on the first press.
const unlockVoice = (): void => {
  voice.start();
  window.removeEventListener('keydown', unlockVoice);
  window.removeEventListener('pointerdown', unlockVoice);
};
window.addEventListener('keydown', unlockVoice);
window.addEventListener('pointerdown', unlockVoice);

/**
 * Open the Dawn News screen at once ("Tuning in"), so dawn never looks like a hang, and return the
 * function that airs the lines when they arrive: one at a time (Next), then hand on (Continue).
 */
function openNews(night: number): (news: BroadcastResponse, done: () => void) => void {
  const screen = element('#news');
  const list = element('[data-news="lines"]');
  const next = element<HTMLButtonElement>('[data-news="next"]');
  const badge = element('[data-news="badge"]');
  element('[data-news="kicker"]').textContent = `The morning after Night ${night}`;
  badge.textContent = 'Tuning in';
  delete badge.dataset.live;
  list.replaceChildren();
  next.textContent = 'Next';
  next.disabled = true;
  next.onclick = null;
  screen.hidden = false;
  next.focus();

  return (news, done) => {
    badge.textContent = news.live ? 'Live' : 'Pre-written';
    badge.dataset.live = String(news.live);
    narrate({ screen, list, next, lines: news.lines, voice, done });
  };
}

/** The story intro before the first Night: Rosa, The Debt and The Undertow. Skippable. */
function playIntro(done: () => void): void {
  voice.start();
  narrate({
    screen: element('#intro'),
    list: element('[data-intro="lines"]'),
    next: element<HTMLButtonElement>('[data-intro="next"]'),
    skip: element<HTMLButtonElement>('[data-intro="skip"]'),
    lines: INTRO,
    voice,
    done,
  });
}

/** The Dawn News request for a Night that just ended. */
function newsRequest(night: number, save: Save, incidents: readonly WireIncident[], moneyEarned: number, ending: Save['ending'] = null, weather: WeatherKind | null = null) {
  // `ending` is set only for the ending's own bulletin: a Free Night's news is not the finale again.
  return { kind: 'dawn-news' as const, night, ending, debt: save.debt, moneyEarned, incidents, weather };
}

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Page markup is missing ${selector}`);
  return found;
}

/** Go to the next Night: a fresh page load keeps each Night's world and renderer independent. */
function nextNight(): void {
  sessionStorage.setItem(AUTOSTART, '1');
  window.location.reload();
}

function showEnding(save: Save): void {
  const screen = element('#ending');
  // A final bulletin, written for the ending (pre-written if the endpoint can't answer).
  const bulletin = element('[data-ending="bulletin"]');
  bulletin.replaceChildren();
  // Its closing line is the one written for the ending (the rest would recap an empty Night).
  void requestBroadcast(newsRequest(save.night - 1, save, [], 0, save.ending), { disabled: aiDisabled })
    .then((news) => {
      const closing = news.lines.slice(-1);
      bulletin.replaceChildren(...closing.map(lineItem));
      if (closing[0]) void voice.speak(closing[0]);
    })
    .catch(() => bulletin.replaceChildren());
  const repaid = save.ending === 'repaid';
  element('[data-ending="kicker"]').textContent = repaid ? 'The Debt' : `Dawn after Night ${save.night - 1}`;
  element('[data-ending="heading"]').textContent = repaid ? 'Paid in full.' : 'The Debt stands.';
  element('[data-ending="text"]').textContent = repaid
    ? 'Rosa is free and clear. Brine Key is still listening, and the Nights are hers now: no deadline, no debt.'
    : 'Five Nights are gone and the money is not there. The collectors keep the station. Rosa starts again from nothing.';
  const go = element<HTMLButtonElement>('[data-ending="go"]');
  go.textContent = repaid ? 'Play a Free Night' : 'Start over';
  go.onclick = () => {
    voice.stop();
    if (!repaid) clearSave(localStorage);
    nextNight();
  };
  screen.hidden = false;
  go.focus();
}

/** The dawn summary: how the Night went, then repay The Debt, buy upgrades, go on. */
function showSummary(initial: Save, summary: NightSummary, persist: boolean): void {
  let save = initial;
  const keep = (next: Save) => {
    save = next;
    if (persist) storeSave(localStorage, save);
    render();
  };
  const rows = element('[data-summary="rows"]');
  const repayButton = element<HTMLButtonElement>('[data-summary="repay"]');
  const upgradeButtons: Record<UpgradeKind, HTMLButtonElement> = {
    engine: element<HTMLButtonElement>('[data-summary="engine"]'),
    armour: element<HTMLButtonElement>('[data-summary="armour"]'),
  };
  const next = element<HTMLButtonElement>('[data-summary="next"]');

  const render = () => {
    element('[data-summary="kicker"]').textContent = `Night ${save.night - 1} · ${moneyLabel(save.money)} in hand`;
    rows.replaceChildren(
      ...summaryRows(summary).flatMap(({ label, value }) => {
        const dt = document.createElement('dt');
        dt.textContent = label;
        const dd = document.createElement('dd');
        dd.textContent = value;
        return [dt, dd];
      }),
    );
    const settled = settle(save);
    element('[data-summary="debt"]').textContent =
      save.ending === 'repaid' ? 'The Debt is paid.' : debtLabel(save.debt, nightsLeft(save), false);
    const pay = repayable(save);
    repayButton.hidden = pay === 0;
    repayButton.textContent = `Repay ${moneyLabel(pay)}`;
    (Object.keys(upgradeButtons) as UpgradeKind[]).forEach((kind) => {
      const offer = upgradeOffer(save, kind);
      upgradeButtons[kind].textContent = offer.label;
      upgradeButtons[kind].disabled = !offer.enabled;
    });
    next.textContent = settled.ending === 'failed' ? 'Face the morning' : 'Next Night';
  };

  // Buttons that vanish or grey out after use hand keyboard focus on to Next Night.
  const keepFocus = (button: HTMLButtonElement) => {
    if (button.hidden || button.disabled) next.focus();
  };
  repayButton.onclick = () => {
    keep(repay(save, repayable(save)));
    if (save.ending === 'repaid') {
      element('#summary').hidden = true;
      showEnding(save);
      return;
    }
    keepFocus(repayButton);
  };
  (Object.keys(upgradeButtons) as UpgradeKind[]).forEach((kind) => {
    upgradeButtons[kind].onclick = () => {
      keep(buyUpgrade(save, kind));
      keepFocus(upgradeButtons[kind]);
    };
  });
  next.onclick = () => {
    keep(settle(save));
    element('#summary').hidden = true;
    if (save.ending === 'failed') showEnding(save);
    else nextNight();
  };

  keep(save);
  element('#summary').hidden = false;
  next.focus();
}

interface NightOptions {
  readonly save: Save;
  readonly seed: number;
  readonly spawn?: Spawn;
  /** Store progress in the browser (off for `?seed=`/`?spawn=` test and filming runs). */
  readonly persist: boolean;
  /** Test and filming runs only: start at this Heat. */
  readonly startingHeat?: number;
}

/** The car bodies are some 4 MB between them: those that have arrived by now are used, the rest stay code-built. */
const MODELS_TIMEOUT_MS = 4000;
/** How long after the page opens the models start downloading, if no Night has asked for them yet. */
const MODELS_START_DELAY_MS = 1500;
/** The people are some 8 MB between them: whoever has arrived by now is used, the rest stay code-built. */
const PEOPLE_TIMEOUT_MS = 6000;
let models: Promise<ModelSource> | null = null;

/**
 * The vehicles that have a generated body (see ASSETS.md) are drawn with it, except on Low quality:
 * a generated body is some thirty times the triangles of a code-built one, which a machine drawing
 * in software feels. `?models=code` keeps every vehicle code-built on any quality, to compare the
 * two or to rule a model out. The files load once, starting as the page opens; a body or person
 * that fails to load, or has not arrived in time, is code-built for this visit. The choice is made
 * as a Night starts.
 */
function readModels(quality: Settings['quality']): Promise<ModelSource> {
  if (quality === 'low' || new URLSearchParams(window.location.search).get('models') === 'code') return Promise.resolve(codeBuiltModels);
  return generatedModels();
}

function generatedModels(): Promise<ModelSource> {
  if (models) return models;
  const after = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms));
  // Vehicles and people load side by side and are given up on separately: slow people cost only the people.
  // The clock starts now, so it covers fetching the loader's own code too.
  const carPatience = after(MODELS_TIMEOUT_MS);
  const faceted = new URLSearchParams(window.location.search).get('models') === 'faceted';
  const vehicles = Promise.race([
    import('./render/generated-models').then(({ loadGeneratedModels }) =>
      // ?models=faceted keeps the faceted bodies, to compare them with the realistic ones.
      loadGeneratedModels(console.warn, undefined, undefined, faceted ? {} : undefined, undefined, carPatience),
    ),
    // Should the loader's code itself not arrive, a little after the bodies' own deadline.
    after(MODELS_TIMEOUT_MS + 1000).then(() => codeBuiltModels),
  ]).catch((error: unknown) => {
    console.warn('Generated vehicles not loaded:', error);
    return codeBuiltModels;
  });
  const keep = (base: ModelSource): ModelSource => base;
  const patience = after(PEOPLE_TIMEOUT_MS);
  const people = Promise.race([
    import('./render/generated-people').then(({ loadPeople }) => loadPeople(console.warn, undefined, undefined, patience)),
    patience.then(() => keep),
  ]).catch((error: unknown) => {
    console.warn('Generated people not loaded:', error);
    return keep;
  });
  models = Promise.all([vehicles, people]).then(([source, dress]) => dress(source));
  return models;
}
// Start fetching once the title screen has settled (a machine that is slow to draw it should not
// also be busy decoding pictures), unless this visit will not draw them. Starting a Night does it too.
window.setTimeout(() => void readModels(settings.quality), MODELS_START_DELAY_MS);

async function playNight({ save, seed, spawn, persist, startingHeat }: NightOptions): Promise<void> {
  const canvas = element<HTMLCanvasElement>('#game');
  const minimap = element<HTMLCanvasElement>('#minimap');
  const fullMap = element<HTMLCanvasElement>('#full-map');

  // The island as it stands tonight (closed Districts barricaded): the same object the simulation uses.
  const layout = nightLayout(brineKey(), unlocksFor(save.night));
  const sim = createSimulation({ seed, save, layout, ...(spawn ? { spawn } : {}), ...(startingHeat ? { startingHeat } : {}), ...readWeather() });
  const view = createWorldView(canvas, layout, { ...readGrade(), quality: settings.quality, models: await readModels(settings.quality) });
  nightHooks.applyQuality = (s) => view.setQuality(s.quality);
  // The Undertow: music, and Dex Marlow breaking in at milestones (subtitled).
  const station = tuneIn({
    night: save.night,
    settings,
    aiDisabled,
    voice,
    primer: save.night === 1 && persist,
    context: () => {
      const now = sim.snapshot();
      // Dex speaks of what is overhead right now: no rain before the squall arrives or after it has gone.
      const weather = now.rain > 0 ? ('squall' as const) : now.weather.kind === 'haze' ? ('haze' as const) : ('clear' as const);
      return { debt: save.debt, moneyEarned: now.stats.moneyEarned, weather };
    },
  });
  // The island's own sound, under the radio: surf, wind, the town, the insects.
  const ambience = ambienceWanted(window.location.search) ? createAmbience() : null;
  const stopWaitingForAmbience = (): void => {
    window.removeEventListener('keydown', startAmbience);
    window.removeEventListener('pointerdown', startAmbience);
  };
  // Browsers start audio only after the player does something: her first key press or click.
  const startAmbience = (): void => {
    ambience?.start();
    stopWaitingForAmbience();
  };
  window.addEventListener('keydown', startAmbience);
  window.addEventListener('pointerdown', startAmbience);
  const hud = createHud(document.body);
  const maps = createIslandMaps(layout, minimap, fullMap);
  const keyboard = createKeyboardInput(window, () => settings.keys);
  const pauseScreen = element('#pause');
  const quit = element<HTMLButtonElement>('[data-pause="quit"]');
  let paused = false;
  let quitArmed = false;

  const pause = (reason: string): void => {
    if (paused || !running) return;
    paused = true;
    keyboard.clear();
    station.pause(true);
    ambience?.pause(true);
    if (maps.isFullMapOpen) maps.toggleFullMap();
    element('[data-pause="reason"]').textContent = reason;
    quitArmed = false;
    quit.textContent = 'Quit to title';
    pauseScreen.hidden = false;
    element<HTMLButtonElement>('[data-pause="resume"]').focus();
  };
  const resume = (): void => {
    if (!paused) return;
    paused = false;
    pauseScreen.hidden = true;
    keyboard.clear();
    station.pause(false);
    ambience?.pause(false);
    // The paused time is not simulated: the next frame starts from now.
    lastTime = performance.now();
  };
  element<HTMLButtonElement>('[data-pause="resume"]').onclick = resume;
  element<HTMLButtonElement>('[data-pause="settings"]').onclick = (event) => settingsScreen.open(event.currentTarget as HTMLElement);
  quit.onclick = () => {
    // Two presses: tonight's progress is lost.
    if (!quitArmed) {
      quitArmed = true;
      quit.textContent = "Press again: tonight's progress is lost";
      return;
    }
    window.location.assign(window.location.pathname + window.location.search);
  };

  // The rules live in night-controls; here the page reads itself into them and acts on the result.
  const screenNow = (): NightScreen => ({
    paused,
    settingsOpen: settingsScreen.isOpen,
    screenOpen: document.querySelector('.screen:not([hidden])') !== null,
    fullMapOpen: maps.isFullMapOpen,
  });
  /** Carry out `intent`; true if it did something (so the browser's own handling should stop). */
  const act = (intent: Intent, event?: KeyboardEvent): boolean => {
    const command = decide(screenNow(), intent);
    switch (command.kind) {
      case 'pause':
        pause(command.reason);
        return true;
      case 'resume':
        resume();
        return true;
      case 'toggle-map':
        maps.toggleFullMap();
        return false;
      case 'trap-tab':
        return event !== undefined && trapTab(pauseScreen, event, document.activeElement);
      case 'ignore':
        return false;
    }
  };
  const startedAt = performance.now();
  window.addEventListener('keydown', (event) => {
    const modifier = event.metaKey || event.ctrlKey || event.altKey;
    const intent = keyIntent({ code: event.code, repeat: event.repeat, modifier, timeStamp: event.timeStamp }, settings.keys, startedAt);
    if (intent !== null && act(intent, event)) event.preventDefault();
  });
  // A hidden tab pauses the Night, and the menu is waiting when the player comes back.
  const onHidden = (): void => {
    if (document.visibilityState === 'hidden') act('hidden');
  };
  document.addEventListener('visibilitychange', onHidden);
  /** The gamepad's page buttons (Start, Back) held last frame. */
  let padHeld: ReadonlySet<Action> = new Set();
  const readPadIntent = (): Intent | null => {
    const pads = connectedPads(navigator);
    const now = new Set(PAD_INTENTS.filter((action) => padHolds(pads, settings.pad, action)));
    const intent = padIntent(padHeld, now);
    padHeld = now;
    return intent;
  };

  const fit = (): void => view.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', fit);
  fit();

  let dawnForced = false;
  /** How long each recent frame's own work took, for the performance report. */
  const frameWork: number[] = [];
  let heard: AmbientMix | null = null;
  window.__static = Object.freeze({
    snapshot: () => sim.snapshot(),
    dawn: () => void (dawnForced = true),
    cue: (trigger: UndertowTrigger) => station.cue(sim.snapshot().tick, trigger),
    stats: () => view.stats(),
    frameWork: () => [...frameWork],
    ambience: () => heard,
    paused: () => paused,
  });

  let previous = sim.snapshot();
  let accumulator = 0;
  let lastTime = performance.now();
  let running = true;

  const endTheNight = (): void => {
    running = false;
    // The next Night draws with a renderer of its own: free this one's GPU memory and listeners.
    window.removeEventListener('resize', fit);
    document.removeEventListener('visibilitychange', onHidden);
    nightHooks.applyQuality = undefined;
    view.dispose();
    stopWaitingForAmbience();
    ambience?.dispose();
    station.dawn();
    const before = sim.snapshot().stats;
    const { save: next, incidents: undrained } = sim.endNight();
    // The whole Night: what the station drained frame by frame, then the final ticks.
    const incidents = [...station.log, ...undrained];
    // A Job still running at dawn fails as the Night ends: count it.
    const summary = { ...before, jobsFailed: before.jobsFailed + incidents.filter((i) => i.kind === 'job-failed' && i.reason === 'dawn').length };
    if (persist) storeSave(localStorage, next);
    // The Dawn News recaps the Night's Incidents, then the summary (where she repays) follows.
    const air = openNews(save.night);
    const toSummary = () => showSummary(next, summary, persist);
    void requestBroadcast(newsRequest(save.night, next, toWire(incidents), summary.moneyEarned, null, sim.snapshot().weather.kind), { disabled: aiDisabled })
      .then((news) => air(news, toSummary))
      .catch(() => {
        // The client never rejects, but if it ever did, dawn must still reach the summary.
        element('#news').hidden = true;
        toSummary();
      });
  };

  const runFrame = (now: number): void => {
    const frameSeconds = (now - lastTime) / 1000;
    const step = advanceClock(accumulator, frameSeconds);
    lastTime = now;
    accumulator = step.accumulator;

    // Devices are polled only on frames that run a tick, so a key tap latched between frames is
    // consumed by a tick rather than cleared by a frame that runs none (high-refresh displays).
    // Every catch-up tick in a frame uses the same input.
    const input = step.ticks > 0 ? combineInputs([keyboard.read(), readConnectedGamepads(navigator, settings.pad)]) : null;
    for (let i = 0; i < step.ticks && input; i++) {
      previous = sim.snapshot();
      sim.tick(input);
    }

    const current = sim.snapshot();
    // On the dawn frame the Night's last Incidents are the Dawn News's, not Dex's.
    const dawning = current.dawn || dawnForced;
    if (step.ticks > 0 && !dawning) station.observe(current.tick, current.heat, sim.drainIncidents());
    view.render(previous, current, step.alpha, frameSeconds);
    if (ambience) {
      const { x, z } = current.protagonist.position;
      ambience.set(
        (heard = ambientMix({
          district: districtAt(layout, x, z),
          shore: shoreDistance(layout, x, z),
          driving: current.vehicle !== null,
          speed: current.vehicle?.speed ?? 0,
          nightProgress: current.nightProgress,
          rain: current.rain,
        })),
      );
    }
    hud.update(current);
    maps.update(current);
    if (dawning) endTheNight();
  };

  const frame = (now: number): void => {
    if (!running) return;
    try {
      // The gamepad's Start pauses and resumes; its Back opens the map. Both are read every frame,
      // so a press is never seen twice.
      const wasPaused = paused;
      const intent = readPadIntent();
      if (intent !== null) act(intent);
      // A Night paused this frame stops now; one resumed this frame runs from the next, on a fresh clock.
      if (wasPaused || paused) {
        requestAnimationFrame(frame);
        return;
      }
      const began = performance.now();
      runFrame(now);
      frameWork.push(performance.now() - began);
      if (frameWork.length > FRAME_SAMPLES) frameWork.shift();
      requestAnimationFrame(frame);
    } catch (error) {
      // Stop the loop visibly rather than freezing on a silent exception (e.g. a lost WebGL context).
      showFatal(error);
    }
  };
  requestAnimationFrame(frame);
}

/** The title screen's Broadcasts and Music switches: stored for next time. */
function showToggles(): void {
  // The switches show and change the stored choice; a `?music=off` style override still applies on top.
  for (const key of ['broadcasts', 'music'] as const) {
    const button = element<HTMLButtonElement>(`[data-title="${key}"]`);
    button.setAttribute('aria-pressed', String(chosen[key]));
    button.onclick = () => {
      const next = { ...chosen, [key]: !chosen[key] };
      saveSettings(next);
      button.setAttribute('aria-pressed', String(next[key]));
    };
  }
}

/** The title screen: Continue the stored save, start a New game, or Reset the save. */
function showTitle(stored: Save | null, start: (save: Save) => void): void {
  const screen = element('#title');
  const line = element('[data-title="save"]');
  const resume = element<HTMLButtonElement>('[data-title="continue"]');
  const fresh = element<HTMLButtonElement>('[data-title="new"]');
  const reset = element<HTMLButtonElement>('[data-title="reset"]');
  const playable = stored !== null && stored.ending !== 'failed';

  line.textContent = !stored
    ? 'No saved game.'
    : stored.ending === 'repaid'
      ? `Free Night ${stored.night} · ${moneyLabel(stored.money)} in hand`
      : stored.ending === 'failed'
        ? 'Your last story ended unpaid.'
        : `Night ${stored.night} · ${moneyLabel(stored.money)} in hand · ${debtLabel(stored.debt, nightsLeft(stored), false)}`;
  resume.hidden = !playable;
  reset.hidden = stored === null;
  showToggles();
  let confirming = false;
  reset.textContent = 'Reset save';

  const begin = (save: Save) => {
    screen.hidden = true;
    start(save);
  };
  resume.onclick = () => stored && begin(stored);
  fresh.onclick = () => {
    clearSave(localStorage);
    const save = newSave();
    storeSave(localStorage, save);
    // A new story opens with Rosa's intro (skippable), then Night 1.
    screen.hidden = true;
    playIntro(() => start(save));
  };
  element<HTMLButtonElement>('[data-title="settings"]').onclick = (event) => settingsScreen.open(event.currentTarget as HTMLElement);
  reset.onclick = () => {
    // Two presses: a reset cannot be undone.
    if (!confirming) {
      confirming = true;
      reset.textContent = 'Press again to erase your progress';
      return;
    }
    clearSave(localStorage);
    showTitle(null, start);
  };
  screen.hidden = false;
  (playable ? resume : fresh).focus();
}

async function start(): Promise<void> {
  await initSimulation();
  const params = new URLSearchParams(window.location.search);
  const spawn = readSpawn();
  // `?seed=` or `?spawn=` runs are for tests and filming: straight in, nothing saved.
  if (params.has('seed') || spawn) {
    sessionStorage.removeItem(AUTOSTART);
    await playNight({ save: newSave(), seed: readSeed(), ...(spawn ? { spawn } : {}), ...readHeat(), persist: false });
    return;
  }
  const stored = loadSave(localStorage);
  // Closed at the last dawn before settling (a reload on the summary): finish that dawn first,
  // so the deadline can't be dodged.
  if (stored && stored.ending === null && stored.night > LAST_NIGHT) {
    showSummary(stored, { moneyEarned: 0, jobsCompleted: 0, jobsFailed: 0, peakHeat: 0, arrests: 0 }, true);
    return;
  }
  const play = (save: Save) => playNight({ save, seed: readSeed(), persist: true }).catch(showFatal);
  if (sessionStorage.getItem(AUTOSTART)) {
    sessionStorage.removeItem(AUTOSTART);
    play(stored && stored.ending !== 'failed' ? stored : newSave());
    return;
  }
  showTitle(stored, play);
}

start().catch(showFatal);
