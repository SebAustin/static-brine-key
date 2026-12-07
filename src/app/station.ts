import { createRadio } from '../audio/music';
import type { Voice } from '../audio/voice';
import { requestBroadcast } from '../broadcast/client';
import type { UndertowTrigger } from '../broadcast/request';
import { createUndertow, SEGMENT_DEADLINE_MS } from '../broadcast/undertow';
import { TICK_RATE, type HeatView, type Incident } from '../sim';
import { createUndertowPanel } from '../ui/undertow-panel';
import { BARKS, PRIMER } from '../voice/script';
import type { Settings } from './settings';

/**
 * The Undertow for one Night: the music on the car radio, Dex Marlow breaking in at milestones,
 * Rosa's own lines (the first Night's primer, her reactions), all spoken and subtitled. The Night
 * loop feeds it each frame and asks it for the Night's log at dawn.
 */
export interface Station {
  /** One frame: the tick, the Heat and the Incidents just drained from the simulation. */
  observe(tick: number, heat: HeatView, fresh: readonly Incident[]): void;
  /** Cue a segment as if a milestone had happened (browser tests). */
  cue(tick: number, trigger: UndertowTrigger): void;
  /** Every Incident drained tonight. */
  readonly log: readonly Incident[];
  /** Dawn: take everyone off the air and keep the music low under the Dawn News. */
  dawn(): void;
  /** The pause menu (or a hidden tab): hold the music and cut the line being spoken. */
  pause(on: boolean): void;
}

export interface StationOptions {
  readonly night: number;
  readonly settings: Settings;
  /** `?ai=off`: segments are pre-written and the endpoint is never called. */
  readonly aiDisabled: boolean;
  readonly voice: Voice;
  /** The first Night: Rosa runs through the controls. */
  readonly primer: boolean;
  readonly context: () => { readonly debt: number; readonly moneyEarned: number; readonly weather?: 'clear' | 'haze' | 'squall' | null };
}

/** Rosa reacts at most this often, so a burst of milestones doesn't become chatter. */
const BARK_GAP_MS = 20_000;

export function tuneIn(options: StationOptions): Station {
  const { voice } = options;
  const radio = createRadio();
  let live = true;
  const panel = createUndertowPanel(document, {
    speak: (line) => voice.speak(line),
    stopSpeaking: () => voice.stop(),
    onSpeaking: (speaking) => live && radio.duck(speaking),
  });
  radio.setMusic(options.settings.music);
  radio.onTrack((track) => panel.nowPlaying(track.title));

  // Browsers start audio only after the player does something: her first key press or click.
  const start = (): void => {
    // With both switches off there is nothing for the radio to play.
    if (options.settings.music || options.settings.broadcasts) radio.start();
    voice.start();
    if (options.primer) panel.enqueue(PRIMER);
    window.removeEventListener('keydown', start);
    window.removeEventListener('pointerdown', start);
  };
  window.addEventListener('keydown', start);
  window.addEventListener('pointerdown', start);

  let barks = 0;
  let lastBark = -Infinity;
  const react = (trigger: UndertowTrigger): void => {
    const now = Date.now();
    // Broadcasts off is music only: Rosa keeps her reactions to herself too (the primer still plays).
    if (!live || !options.settings.broadcasts || now - lastBark < BARK_GAP_MS) return;
    lastBark = now;
    const lines = BARKS[trigger];
    panel.enqueue([lines[barks++ % lines.length]!]);
  };

  const undertow = createUndertow({
    enabled: options.settings.broadcasts,
    night: options.night,
    ticksPerSecond: TICK_RATE,
    // Give up on the request when the pre-written segment airs, so a late answer isn't waited on.
    request: (request) => requestBroadcast(request, { disabled: options.aiDisabled, timeoutMs: SEGMENT_DEADLINE_MS }),
    context: options.context,
    onMilestone: react,
    onBreakIn: () => radio.sting(),
    air: (segment) => {
      if (!live) return;
      panel.enqueue(segment.lines, { badge: segment.live ? 'live' : 'pre-written' });
    },
  });

  return {
    observe: (tick, heat, fresh) => undertow.observe(tick, heat, fresh),
    cue: (tick, trigger) => {
      react(trigger);
      undertow.cue(tick, trigger);
    },
    get log() {
      return undertow.log;
    },
    pause(on) {
      radio.pause(on);
      voice.pause(on);
    },
    dawn() {
      live = false;
      radio.duck(true);
      panel.silence();
    },
  };
}
