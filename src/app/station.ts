import { createRadio } from '../audio/music';
import { requestBroadcast } from '../broadcast/client';
import type { UndertowTrigger } from '../broadcast/request';
import { createUndertow, SEGMENT_DEADLINE_MS } from '../broadcast/undertow';
import { TICK_RATE, type HeatView, type Incident } from '../sim';
import { createUndertowPanel } from '../ui/undertow-panel';
import type { Settings } from './settings';

/**
 * The Undertow for one Night: the music on the car radio, Dex Marlow breaking in at milestones,
 * and his subtitles. The Night loop feeds it each frame and asks it for the Night's log at dawn.
 */
export interface Station {
  /** One frame: the tick, the Heat and the Incidents just drained from the simulation. */
  observe(tick: number, heat: HeatView, fresh: readonly Incident[]): void;
  /** Cue a segment as if a milestone had happened (browser tests). */
  cue(tick: number, trigger: UndertowTrigger): void;
  /** Every Incident drained tonight. */
  readonly log: readonly Incident[];
  /** Dawn: take Dex off the air and keep the music low under the Dawn News. */
  dawn(): void;
}

export interface StationOptions {
  readonly night: number;
  readonly settings: Settings;
  /** `?ai=off`: segments are pre-written and the endpoint is never called. */
  readonly aiDisabled: boolean;
  readonly context: () => { readonly debt: number; readonly moneyEarned: number };
}

export function tuneIn(options: StationOptions): Station {
  const radio = createRadio();
  const panel = createUndertowPanel(document);
  radio.setMusic(options.settings.music);
  radio.onTrack((track) => panel.nowPlaying(track.title));

  // Browsers start audio only after the player does something: her first key press or click.
  const start = (): void => {
    if (options.settings.music || options.settings.broadcasts) radio.start();
    window.removeEventListener('keydown', start);
    window.removeEventListener('pointerdown', start);
  };
  window.addEventListener('keydown', start);
  window.addEventListener('pointerdown', start);

  let live = true;
  const undertow = createUndertow({
    enabled: options.settings.broadcasts,
    night: options.night,
    ticksPerSecond: TICK_RATE,
    // Give up on the request when the pre-written segment airs, so a late answer isn't waited on.
    request: (request) => requestBroadcast(request, { disabled: options.aiDisabled, timeoutMs: SEGMENT_DEADLINE_MS }),
    context: options.context,
    onBreakIn: () => {
      radio.sting();
      radio.duck(true);
    },
    air: (segment) => {
      if (!live) return;
      panel.air(segment.lines, segment.live, () => live && radio.duck(false));
    },
  });

  return {
    observe: (tick, heat, fresh) => undertow.observe(tick, heat, fresh),
    cue: (tick, trigger) => undertow.cue(tick, trigger),
    get log() {
      return undertow.log;
    },
    dawn() {
      live = false;
      radio.duck(true);
      panel.silence();
    },
  };
}
