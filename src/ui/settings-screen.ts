import { QUALITY_LEVELS, VOLUME_CHANNELS, VOLUME_LABELS, type Quality, type Settings } from '../app/settings';
import {
  ACTION_LABELS,
  ACTIONS,
  assignKey,
  assignPad,
  canBindKey,
  clearKey,
  DEFAULT_KEYS,
  DEFAULT_PAD,
  keyLabel,
  padLabel,
  RESERVED_KEY,
  type Action,
} from '../input/bindings';
import { firstHeld, restingAxes, type GamepadLike } from '../input/gamepad';
import { trapTab } from './focus';

/**
 * The settings screen, reachable from the title and from the pause menu. Everything works from the
 * keyboard: Tab moves through it (and stays inside it), the sliders take the arrow keys, and a
 * control is remapped by pressing it and then the new key or button. Every change is saved at once.
 */
export interface SettingsScreen {
  /** Show it; focus returns to `opener` when it closes. */
  open(opener: HTMLElement | null): void;
  readonly isOpen: boolean;
}

export interface SettingsScreenOptions {
  /** The settings as stored now. */
  load(): Settings;
  /** Store and apply a change. */
  save(next: Settings): void;
  /** The gamepads connected now (for remapping). */
  pads(): readonly (GamepadLike | null)[];
  onClose?(): void;
}

const QUALITY_TEXT: Readonly<Record<Quality, string>> = {
  low: 'Low: fewer pixels, a shorter view, no street props. For older laptops.',
  medium: 'Medium: the full island at standard resolution.',
  high: 'High: sharp on high-DPI screens, and a longer view.',
};

/** A gamepad remap waits this long for a button, then gives up. */
const PAD_WAIT_MS = 8000;

function find<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Page markup is missing ${selector}`);
  return found;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

export function createSettingsScreen(root: ParentNode, options: SettingsScreenOptions): SettingsScreen {
  const screen = find(root, '#settings');
  const sound = find(root, '[data-settings="sound"]');
  const graphics = find(root, '[data-settings="graphics"]');
  const rows = find(root, '[data-settings="controls"] tbody');
  const capture = find(root, '[data-settings="capture"]');
  const done = find<HTMLButtonElement>(root, '[data-settings="done"]');
  const reset = find<HTMLButtonElement>(root, '[data-settings="reset"]');
  let opener: HTMLElement | null = null;
  /** A remap in progress: cancel it (and say why) or finish it. */
  let pending: { cancel: (message: string) => void } | null = null;

  const update = (change: (s: Settings) => Settings): void => options.save(change(options.load()));

  // Sound: one slider per channel, 0–100 %.
  VOLUME_CHANNELS.forEach((channel) => {
    const id = `volume-${channel}`;
    const output = make('output');
    output.setAttribute('for', id);
    // The slider announces its own value (aria-valuetext): don't read the readout out twice.
    output.setAttribute('aria-live', 'off');
    const slider = make('input', { type: 'range', id, min: '0', max: '100', step: '5' });
    slider.dataset.volume = channel;
    const show = (value: number) => {
      output.value = `${Math.round(value * 100)}%`;
      slider.value = String(Math.round(value * 100));
      slider.setAttribute('aria-valuetext', output.value);
    };
    slider.addEventListener('input', () => {
      const value = Number(slider.value) / 100;
      show(value);
      update((s) => ({ ...s, volume: { ...s.volume, [channel]: value } }));
    });
    sound.append(make('div', { className: 'slider' }, make('label', { htmlFor: id }, VOLUME_LABELS[channel]), slider, output));
    screen.addEventListener('settings:refresh', () => show(options.load().volume[channel]));
  });

  // Graphics: three presets as a radio group (arrow keys move between them).
  QUALITY_LEVELS.forEach((level) => {
    const id = `quality-${level}`;
    const radio = make('input', { type: 'radio', name: 'quality', id, value: level });
    radio.addEventListener('change', () => radio.checked && update((s) => ({ ...s, quality: level })));
    graphics.append(make('div', { className: 'choice' }, radio, make('label', { htmlFor: id }, QUALITY_TEXT[level])));
    screen.addEventListener('settings:refresh', () => (radio.checked = options.load().quality === level));
  });
  graphics.append(make('p', { className: 'hint' }, 'Edge smoothing changes from the next Night; the rest at once.'));

  // Controls: two keyboard slots and one gamepad control per action.
  const say = (message: string) => (capture.textContent = message);

  /** This slot's button as drawn now (the table is redrawn after every change). */
  const slotButton = (bind: string) => rows.querySelector<HTMLButtonElement>(`[data-bind="${bind}"]`);
  const waiting = (bind: string, text: string, label: string) => {
    const button = slotButton(bind);
    if (!button) return;
    button.textContent = text;
    button.setAttribute('aria-label', label);
  };

  const captureKey = (action: Action, slot: 0 | 1): void => {
    // Finish any remap in progress first: that redraws the table.
    pending?.cancel('');
    waiting(`${action}:${slot}`, 'Press a key…', `${ACTION_LABELS[action]}, key ${slot + 1}: waiting for a key.`);
    say(`Press a key for ${ACTION_LABELS[action]}. Escape cancels; Delete clears it.`);
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === RESERVED_KEY) return finish('Cancelled.');
      if (event.code === 'Delete' || event.code === 'Backspace') {
        update((s) => ({ ...s, keys: clearKey(s.keys, action, slot) }));
        return finish(`${ACTION_LABELS[action]}: key cleared.`);
      }
      if (!canBindKey(event.code)) return say(`${keyLabel(event.code)} can't be used. Press another key, or Escape to cancel.`);
      update((s) => ({ ...s, keys: assignKey(s.keys, action, slot, event.code) }));
      finish(`${ACTION_LABELS[action]}: ${keyLabel(event.code)}.`);
    };
    const finish = (message: string) => {
      window.removeEventListener('keydown', onKey, true);
      pending = null;
      render();
      say(message);
      // The table was redrawn: put focus back on this slot's new button.
      slotButton(`${action}:${slot}`)?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    pending = { cancel: finish };
  };

  const capturePad = (action: Action): void => {
    pending?.cancel('');
    waiting(`${action}:pad`, 'Press a button…', `${ACTION_LABELS[action]}, gamepad: waiting for a button or stick.`);
    say(`Press a gamepad button or push a stick for ${ACTION_LABELS[action]}. Escape cancels.`);
    const started = performance.now();
    // Sticks count from where they rest now; and every button must be let go first, so the
    // press that opened this isn't taken.
    const rest = restingAxes(options.pads());
    const held = () => firstHeld(options.pads(), rest);
    let released = held() === null;
    let frame = 0;
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== RESERVED_KEY) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      finish('Cancelled.');
    };
    const poll = () => {
      const control = held();
      if (!released) released = control === null;
      else if (control) {
        update((s) => ({ ...s, pad: assignPad(s.pad, action, control) }));
        return finish(`${ACTION_LABELS[action]}: ${padLabel(control)}.`);
      }
      if (performance.now() - started > PAD_WAIT_MS) return finish('No gamepad input. Nothing changed.');
      frame = requestAnimationFrame(poll);
    };
    const finish = (message: string) => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey, true);
      pending = null;
      render();
      say(message);
      slotButton(`${action}:pad`)?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    frame = requestAnimationFrame(poll);
    pending = { cancel: finish };
  };

  const render = () => {
    const { keys, pad } = options.load();
    rows.replaceChildren(
      ...ACTIONS.map((action) => {
        const cells = ([0, 1] as const).map((slot) => {
          const label = keyLabel(keys[action][slot]);
          const button = make('button', { type: 'button', className: 'bind', textContent: label });
          button.dataset.bind = `${action}:${slot}`;
          button.setAttribute('aria-label', `${ACTION_LABELS[action]}, key ${slot + 1}: ${label === '—' ? 'none' : label}. Press to change.`);
          button.addEventListener('click', () => captureKey(action, slot));
          return make('td', {}, button);
        });
        const padText = padLabel(pad[action]);
        const padButton = make('button', { type: 'button', className: 'bind', textContent: padText });
        padButton.dataset.bind = `${action}:pad`;
        padButton.setAttribute('aria-label', `${ACTION_LABELS[action]}, gamepad: ${padText === '—' ? 'none' : padText}. Press to change.`);
        padButton.addEventListener('click', () => capturePad(action));
        const name = make('th', { scope: 'row' }, ACTION_LABELS[action]);
        if (action === 'pause') name.append(make('span', { className: 'note' }, ' (Esc always pauses)'));
        return make('tr', {}, name, ...cells, make('td', {}, padButton));
      }),
    );
  };

  const close = () => {
    pending?.cancel('');
    screen.hidden = true;
    window.removeEventListener('keydown', onKeys, true);
    say('');
    opener?.focus();
    options.onClose?.();
  };

  // While open, the screen owns the keyboard: Escape closes it, Tab stays inside it.
  const onKeys = (event: KeyboardEvent) => {
    if (pending) return;
    if (event.code === RESERVED_KEY) {
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
      return;
    }
    if (trapTab(screen, event, document.activeElement)) event.preventDefault();
  };

  done.addEventListener('click', close);
  reset.addEventListener('click', () => {
    pending?.cancel('');
    update((s) => ({ ...s, keys: DEFAULT_KEYS, pad: DEFAULT_PAD }));
    render();
    say('Controls reset to the defaults.');
  });

  return {
    open(from) {
      opener = from;
      screen.dispatchEvent(new Event('settings:refresh'));
      render();
      screen.hidden = false;
      window.addEventListener('keydown', onKeys, true);
      find<HTMLInputElement>(screen, 'input[type="range"]').focus();
    },
    get isOpen() {
      return !screen.hidden;
    },
  };
}
