import type { Voice } from '../audio/voice';
import type { BroadcastLine } from '../broadcast/lines';
import { lineMs } from './undertow-panel';

/**
 * Spoken lines on a full screen (the Dawn News, the story intro): each line appears and is said,
 * then the next comes in on its own. Next cuts a line short and moves on, Skip (if any) leaves at
 * once, and at the end Next becomes Continue. With reduced motion every line shows at once and is
 * still spoken in order.
 */
export interface NarrationOptions {
  readonly screen: HTMLElement;
  readonly list: HTMLElement;
  readonly next: HTMLButtonElement;
  readonly skip?: HTMLButtonElement;
  readonly lines: readonly BroadcastLine[];
  readonly voice: Voice;
  readonly done: () => void;
}

/** The pause after a spoken line before the next comes in. */
const PAUSE_MS = 450;
/** A press meant for Next that lands just as the last line appears must not skip what follows. */
const CONTINUE_GRACE_MS = 600;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const SPEAKER_LABELS: Readonly<Record<BroadcastLine['speaker'], string>> = { anchor: 'Anchor', reporter: 'Reporter', dex: 'Dex', rosa: 'Rosa' };

export function lineItem(line: BroadcastLine): HTMLLIElement {
  const li = document.createElement('li');
  const who = document.createElement('span');
  who.className = 'speaker';
  who.textContent = SPEAKER_LABELS[line.speaker];
  const text = document.createElement('span');
  text.textContent = line.text;
  li.append(who, text);
  return li;
}

export function narrate({ screen, list, next, skip, lines, voice, done }: NarrationOptions): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = 0;
  let continueFrom = Infinity;
  let closed = false;

  const close = (): void => {
    if (closed) return;
    closed = true;
    voice.stop();
    screen.hidden = true;
    done();
  };
  const speakThenAdvance = (index: number): void => {
    const line = lines[index]!;
    voice.stop();
    void voice
      .speak(line)
      .then((source) => wait(source === 'silent' ? lineMs(line.text) : PAUSE_MS))
      .then(() => {
        if (!closed && shown === index + 1 && shown < lines.length) reveal();
      });
  };
  const reveal = (): void => {
    if (shown < lines.length) {
      list.append(lineItem(lines[shown]!));
      shown += 1;
      if (!reduced) speakThenAdvance(shown - 1);
    }
    const finished = shown >= lines.length;
    next.textContent = finished ? 'Continue' : 'Next';
    if (finished && continueFrom === Infinity) continueFrom = performance.now() + CONTINUE_GRACE_MS;
  };

  list.replaceChildren();
  if (reduced) {
    while (shown < lines.length) reveal();
    void lines.reduce((spoken, line) => spoken.then(async () => void (closed || (await voice.speak(line)))), Promise.resolve());
  } else reveal();
  next.onclick = () => {
    if (shown < lines.length) return reveal();
    if (performance.now() < continueFrom) return;
    close();
  };
  if (skip) {
    skip.onclick = close;
    // Escape skips too, while this screen is up.
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || closed) return;
      event.preventDefault();
      close();
    };
    screen.addEventListener('keydown', onKey);
  }
  next.disabled = false;
  screen.hidden = false;
  next.focus();
}
