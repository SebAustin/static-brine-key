import { NEUTRAL_INPUT, type PlayerInput } from '../sim';

const THROTTLE_KEYS = ['KeyW', 'ArrowUp'];
const BRAKE_KEYS = ['KeyS', 'ArrowDown'];
const LEFT_KEYS = ['KeyA', 'ArrowLeft'];
const RIGHT_KEYS = ['KeyD', 'ArrowRight'];
const HANDBRAKE_KEYS = ['Space'];
const INTERACT_KEYS = ['KeyE'];
const GAME_KEYS = new Set([
  ...THROTTLE_KEYS, ...BRAKE_KEYS, ...LEFT_KEYS, ...RIGHT_KEYS, ...HANDBRAKE_KEYS, ...INTERACT_KEYS,
]);

export interface KeyboardInput {
  read(): PlayerInput;
  dispose(): void;
}

/** Maps held keys onto the device-agnostic PlayerInput. Remapping arrives in ticket 18. */
export function createKeyboardInput(target: Window): KeyboardInput {
  const held = new Set<string>();
  /** Keys pressed since the last read, so a tap shorter than a frame is never missed. */
  const tapped = new Set<string>();
  const anyHeld = (codes: readonly string[]): boolean => codes.some((code) => held.has(code));
  const anyTapped = (codes: readonly string[]): boolean => codes.some((code) => tapped.has(code));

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
    if (!GAME_KEYS.has(event.code)) return;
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
      const interact = anyHeld(INTERACT_KEYS) || anyTapped(INTERACT_KEYS);
      tapped.clear();
      return {
        ...NEUTRAL_INPUT,
        throttle: anyHeld(THROTTLE_KEYS) ? 1 : 0,
        brake: anyHeld(BRAKE_KEYS) ? 1 : 0,
        steer: (anyHeld(RIGHT_KEYS) ? 1 : 0) - (anyHeld(LEFT_KEYS) ? 1 : 0),
        handbrake: anyHeld(HANDBRAKE_KEYS),
        interact,
      };
    },
    dispose() {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', onBlur);
      target.document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
