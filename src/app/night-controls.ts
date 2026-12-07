import { keysFor, RESERVED_KEY, type Action, type KeyBindings } from '../input/bindings';

/**
 * The rules for the page's own controls during a Night: pause, resume, the full map, and Tab in the
 * pause menu. Keyboard, gamepad and the hidden-tab signal are each turned into an Intent, and one
 * rule set decides what every Intent does, so the devices can never disagree. Pure: the page reads
 * the DOM into these values and carries out the Command.
 */

/** What a key, button or page event asks of the Night. */
export type Intent = 'escape' | 'pause' | 'map' | 'tab' | 'hidden';

/** What the page should do about it. */
export type Command =
  | { readonly kind: 'pause'; readonly reason: string }
  | { readonly kind: 'resume' }
  | { readonly kind: 'toggle-map' }
  /** Move focus within the pause menu (the page's focus trap does it). */
  | { readonly kind: 'trap-tab' }
  | { readonly kind: 'ignore' };

/** What is on screen now. */
export interface NightScreen {
  readonly paused: boolean;
  /** The settings screen owns the keyboard while it is open. */
  readonly settingsOpen: boolean;
  /** A full-page screen (summary, ending) is up: its buttons own the keys. */
  readonly screenOpen: boolean;
  readonly fullMapOpen: boolean;
}

/** The parts of a keydown the rules need. */
export interface KeyFacts {
  readonly code: string;
  readonly repeat: boolean;
  /** Ctrl, Alt or Meta held: a browser shortcut, never game input. */
  readonly modifier: boolean;
  /** When the key went down, on the page's clock. */
  readonly timeStamp: number;
}

export const ON_HOLD = 'The Night is on hold.';
export const AWAY = 'Paused while you were away.';

const IGNORE: Command = { kind: 'ignore' };

/**
 * The Intent a keydown carries, or null. A key that went down before the Night began (the Escape
 * that skipped the intro) is ignored, as are held-down repeats and modifier chords. Tab is the
 * exception: held down, it keeps moving focus.
 */
export function keyIntent(key: KeyFacts, keys: KeyBindings, nightStartedAt: number): Intent | null {
  if (key.timeStamp < nightStartedAt) return null;
  if (key.code === 'Tab') return 'tab';
  if (key.repeat || key.modifier) return null;
  if (key.code === RESERVED_KEY) return 'escape';
  if (keysFor(keys, 'pause').includes(key.code)) return 'pause';
  if (keysFor(keys, 'map').includes(key.code)) return 'map';
  return null;
}

/** What `intent` does with `screen` as it is. */
export function decide(screen: NightScreen, intent: Intent): Command {
  if (screen.settingsOpen) return IGNORE;
  if (screen.paused) {
    if (intent === 'tab') return { kind: 'trap-tab' };
    return intent === 'escape' || intent === 'pause' ? { kind: 'resume' } : IGNORE;
  }
  if (intent === 'hidden') return { kind: 'pause', reason: AWAY };
  if (screen.screenOpen || intent === 'tab') return IGNORE;
  if (intent === 'map' || (intent === 'escape' && screen.fullMapOpen)) return { kind: 'toggle-map' };
  return { kind: 'pause', reason: ON_HOLD };
}

/** The gamepad actions that act on the page itself, highest priority first. */
export const PAD_INTENTS = ['pause', 'map'] as const satisfies readonly (Action & Intent)[];

/**
 * The gamepad's Intent this frame: a page button held now that was not held last frame, so each
 * press counts once. At most one per frame, and Start wins over Back: pressed together while
 * paused, they resume without also opening the map.
 */
export function padIntent(before: ReadonlySet<Action>, now: ReadonlySet<Action>): Intent | null {
  return PAD_INTENTS.find((action) => now.has(action) && !before.has(action)) ?? null;
}
