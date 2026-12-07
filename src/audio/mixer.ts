import { DEFAULT_VOLUMES, type VolumeChannel, type Volumes } from '../app/settings';
import type { Speaker } from '../broadcast/lines';

/**
 * The game's volume channels, shared by everything that makes a sound: the radio (music and the
 * station sting), the voice (Rosa, and the Broadcast speakers) and the ambient sound bed. A change in the settings
 * reaches whatever is playing at once.
 */
export interface Mixer {
  readonly volumes: Volumes;
  set(volumes: Volumes): void;
  /** Called after every change; returns a function that stops listening. */
  onChange(listener: (volumes: Volumes) => void): () => void;
}

/** Which channel a speaker's lines play on: Rosa has her own; Dex and the news are the Broadcasts. */
export function speakerChannel(speaker: Speaker): VolumeChannel {
  return speaker === 'rosa' ? 'rosa' : 'broadcasts';
}

/**
 * A slider position (0..1) as a gain. Hearing is roughly logarithmic, so a straight line would put
 * most of the audible change in the bottom few percent; squaring spreads it across the slider.
 */
export function gainFor(level: number): number {
  const v = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
  return v * v;
}

export function createMixer(initial: Volumes = DEFAULT_VOLUMES): Mixer {
  let volumes = initial;
  const listeners = new Set<(volumes: Volumes) => void>();
  return {
    get volumes() {
      return volumes;
    },
    set(next) {
      volumes = next;
      listeners.forEach((listener) => listener(volumes));
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The page's one mixer. */
export const mixer = createMixer();
