import type { BroadcastLine } from '../broadcast/lines';

/**
 * The Undertow on screen: Dex Marlow's segments as subtitles, one line at a time, and the name of
 * each track as it starts. Every word Dex says is shown here (voices arrive with ticket 16).
 */
export interface UndertowPanel {
  /** Show a segment's lines in turn; `done` runs when the last one has been read. */
  air(lines: readonly BroadcastLine[], live: boolean, done?: () => void): void;
  nowPlaying(title: string): void;
  /** Off the air for good (dawn): nothing more is shown. */
  silence(): void;
}

const NOW_PLAYING_MS = 6000;

/** How long a subtitle stays up: long enough to read at a relaxed pace. */
export function lineMs(text: string): number {
  const words = text.trim().split(/\s+/).length;
  return Math.min(9000, Math.max(3000, 1500 + words * 330));
}

export function createUndertowPanel(root: ParentNode): UndertowPanel {
  const find = <T extends HTMLElement>(selector: string): T => {
    const found = root.querySelector<T>(selector);
    if (!found) throw new Error(`Page markup is missing ${selector}`);
    return found;
  };
  const panel = find('#undertow');
  const line = find('[data-undertow="line"]');
  const text = find('[data-undertow="text"]');
  const badge = find('[data-undertow="live"]');
  const playing = find('[data-undertow="playing"]');
  const announce = find('[data-undertow="announce"]');
  let playingTimer: ReturnType<typeof setTimeout> | undefined;
  let onAir = false;
  let silenced = false;

  const refresh = (): void => {
    panel.hidden = line.hidden && playing.hidden;
  };

  return {
    air(lines, live, done) {
      if (silenced) return;
      onAir = true;
      playing.hidden = true;
      badge.textContent = live ? 'Live' : 'Pre-written';
      badge.dataset.live = String(live);
      const show = (index: number): void => {
        const next = lines[index];
        if (silenced) return;
        if (!next) {
          onAir = false;
          line.hidden = true;
          refresh();
          done?.();
          return;
        }
        text.textContent = next.text;
        announce.textContent = `Dex Marlow: ${next.text}`;
        line.hidden = false;
        refresh();
        setTimeout(() => show(index + 1), lineMs(next.text));
      };
      show(0);
    },
    nowPlaying(title) {
      if (onAir || silenced) return;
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
      panel.hidden = true;
    },
  };
}
