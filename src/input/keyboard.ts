import { NEUTRAL_INPUT, type PlayerInput } from '../sim';
import { DEFAULT_KEYS, keysFor, type Action, type KeyBindings } from './bindings';

/** The actions the keyboard feeds into the simulation (the map and pause are handled by the page). */
const DRIVING: readonly Action[] = ['throttle', 'brake', 'left', 'right', 'handbrake', 'interact'];

export interface KeyboardInput {
  read(): PlayerInput;
  /** Forget held keys (on pause: a key released behind the menu must not stay down). */
  clear(): void;
  dispose(): void;
}

/**
 * Maps held keys onto the device-agnostic PlayerInput, through the player's key bindings (read
 * afresh each time, so a remap in the settings takes effect at once).
 */
export function createKeyboardInput(target: Window, bindings: () => KeyBindings = () => DEFAULT_KEYS): KeyboardInput {
  const held = new Set<string>();
  /** Keys pressed since the last read, so a tap shorter than a frame is never missed. */
  const tapped = new Set<string>();
  const keys = (action: Action): readonly string[] => keysFor(bindings(), action);
  const anyHeld = (action: Action): boolean => keys(action).some((code) => held.has(code));
  const anyTapped = (action: Action): boolean => keys(action).some((code) => tapped.has(code));
  const isGameKey = (code: string): boolean => DRIVING.some((action) => keys(action).includes(code));

  // Only a control on a screen that is showing: a button left focused on a hidden screen must not
  // swallow the driving keys.
  const isControl = (element: EventTarget | null): boolean => {
    if (typeof (element as Element | null)?.closest !== 'function') return false;
    const el = element as Element;
    return el.closest('button, input, select, textarea, a[href]') !== null && el.closest('[hidden]') === null;
  };
  const onDown = (event: KeyboardEvent): void => {
    // Leave browser and OS shortcuts (Cmd+D, Ctrl+A...) alone. On macOS, keyup is not
    // delivered for keys released while Cmd is held, so tracking them would leave keys stuck.
    if (event.metaKey || event.ctrlKey || event.altKey) {
      held.clear();
      return;
    }
    if (!isGameKey(event.code)) return;
    // A focused control on a screen (the Dawn News, the summary) keeps Space and arrows for itself.
    if (isControl(event.target)) return;
    event.preventDefault();
    held.add(event.code);
    if (!event.repeat) tapped.add(event.code);
  };
  const onUp = (event: KeyboardEvent): void => {
    held.delete(event.code);
  };
  const onBlur = (): void => held.clear();
  const onVisibility = (): void => {
    if (target.document.visibilityState === 'hidden') held.clear();
  };

  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  target.addEventListener('blur', onBlur);
  target.document.addEventListener('visibilitychange', onVisibility);

  return {
    read() {
      const interact = anyHeld('interact') || anyTapped('interact');
      tapped.clear();
      return {
        ...NEUTRAL_INPUT,
        throttle: anyHeld('throttle') ? 1 : 0,
        brake: anyHeld('brake') ? 1 : 0,
        steer: (anyHeld('right') ? 1 : 0) - (anyHeld('left') ? 1 : 0),
        handbrake: anyHeld('handbrake'),
        interact,
      };
    },
    clear() {
      held.clear();
      tapped.clear();
    },
    dispose() {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', onBlur);
      target.document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
