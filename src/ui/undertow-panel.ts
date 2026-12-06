import type { VoiceSource } from '../audio/voice';
import type { BroadcastLine, Speaker } from '../broadcast/lines';

/**
 * Spoken lines during a Night, subtitled bottom right: Dex Marlow's segments on The Undertow and
 * Rosa's own lines (the primer, her reactions). They queue and play one at a time; each subtitle
 * stays up while its line is spoken, or long enough to read when it can't be.
 */
export interface UndertowPanel {
  /** Queue lines. `badge` is for Broadcasts (Live / Pre-written); `done` runs after the last. */
  enqueue(lines: readonly BroadcastLine[], options?: { readonly badge?: 'live' | 'pre-written'; readonly done?: () => void }): void;
  nowPlaying(title: string): void;
  /** Off the air for good (dawn): stop speaking and show nothing more. */
  silence(): void;
}

const NOW_PLAYING_MS = 6000;
/** A spoken line stays up this much longer, so the end of it can be read. */
const LINGER_MS = 500;

const NAMES: Readonly<Record<Speaker, string>> = { dex: 'Dex Marlow', rosa: 'Rosa', anchor: 'Dawn News', reporter: 'Dawn News' };

/** How long a subtitle stays up when its line can't be heard: long enough to read at a relaxed pace. */
export function lineMs(text: string): number {
  const words = text.trim().split(/\s+/).length;
  return Math.min(9000, Math.max(3000, 1500 + words * 330));
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface PanelOptions {
  /** Speak a line; resolves when it has been said ('silent' when it couldn't be). */
  readonly speak?: (line: BroadcastLine) => Promise<VoiceSource>;
  readonly stopSpeaking?: () => void;
  /** Lines are being spoken (to duck the music). */
  readonly onSpeaking?: (speaking: boolean) => void;
}

export function createUndertowPanel(root: ParentNode, options: PanelOptions = {}): UndertowPanel {
  const find = <T extends HTMLElement>(selector: string): T => {
    const found = root.querySelector<T>(selector);
    if (!found) throw new Error(`Page markup is missing ${selector}`);
    return found;
  };
  const panel = find('#undertow');
  const line = find('[data-undertow="line"]');
  const who = find('[data-undertow="speaker"]');
  const text = find('[data-undertow="text"]');
  const badge = find('[data-undertow="live"]');
  const playing = find('[data-undertow="playing"]');
  const announce = find('[data-undertow="announce"]');
  let playingTimer: ReturnType<typeof setTimeout> | undefined;
  let silenced = false;
  let queue: Promise<void> = Promise.resolve();
  let pending = 0;

  const refresh = (): void => {
    panel.hidden = silenced || (line.hidden && playing.hidden);
  };

  const say = async (next: BroadcastLine): Promise<void> => {
    if (silenced) return;
    who.textContent = NAMES[next.speaker];
    text.textContent = next.text;
    announce.textContent = `${NAMES[next.speaker]}: ${next.text}`;
    line.hidden = false;
    playing.hidden = true;
    refresh();
    const started = Date.now();
    const source = options.speak ? await options.speak(next) : 'silent';
    // Unheard (or cut short): leave the subtitle up long enough to read.
    const readable = source === 'silent' ? lineMs(next.text) : LINGER_MS;
    await wait(Math.max(LINGER_MS, readable - (source === 'silent' ? Date.now() - started : 0)));
  };

  return {
    enqueue(lines, opts = {}) {
      if (silenced || lines.length === 0) return;
      pending += 1;
      queue = queue.then(async () => {
        if (silenced) return;
        options.onSpeaking?.(true);
        badge.hidden = !opts.badge;
        badge.textContent = opts.badge === 'live' ? 'Live' : 'Pre-written';
        badge.dataset.live = String(opts.badge === 'live');
        try {
          for (const next of lines) await say(next);
        } catch {
          // A line that failed to play must not take the rest of the Night's lines with it.
        }
        pending -= 1;
        if (pending === 0) {
          line.hidden = true;
          refresh();
          options.onSpeaking?.(false);
        }
        opts.done?.();
      });
    },
    nowPlaying(title) {
      if (pending > 0 || silenced) return;
      playing.textContent = `Now playing · ${title}`;
      announce.textContent = `Now playing on The Undertow: ${title}`;
      playing.hidden = false;
      refresh();
      clearTimeout(playingTimer);
      playingTimer = setTimeout(() => {
        playing.hidden = true;
        refresh();
      }, NOW_PLAYING_MS);
    },
    silence() {
      silenced = true;
      clearTimeout(playingTimer);
      options.stopSpeaking?.();
      refresh();
    },
  };
}
