/**
 * Which keys and gamepad controls drive each action. Pure data and pure functions, so the settings
 * screen, the keyboard, the gamepad and the tests all share one source of truth.
 */
export const ACTIONS = ['throttle', 'brake', 'left', 'right', 'handbrake', 'interact', 'map', 'pause'] as const;
export type Action = (typeof ACTIONS)[number];

export const ACTION_LABELS: Readonly<Record<Action, string>> = {
  throttle: 'Accelerate / walk',
  brake: 'Brake / reverse',
  left: 'Steer left',
  right: 'Steer right',
  handbrake: 'Handbrake / jump',
  interact: 'Get in / out, accept Job',
  map: 'Map',
  pause: 'Pause',
};

/** Two keyboard slots per action: a primary and an alternative (null when unset). */
export type KeySlots = readonly [string | null, string | null];
export type KeyBindings = Readonly<Record<Action, KeySlots>>;

/** A gamepad control: a button, or one direction of a stick axis. */
export type PadControl =
  | { readonly kind: 'button'; readonly index: number }
  | { readonly kind: 'axis'; readonly index: number; readonly direction: 1 | -1 };
export type PadBindings = Readonly<Record<Action, PadControl | null>>;

export const DEFAULT_KEYS: KeyBindings = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space', null],
  interact: ['KeyE', null],
  map: ['KeyM', null],
  pause: ['KeyP', null],
};

/** W3C "standard" gamepad layout: RT/LT on the triggers, the left stick to steer, A, Y, Back, Start. */
export const DEFAULT_PAD: PadBindings = {
  throttle: { kind: 'button', index: 7 },
  brake: { kind: 'button', index: 6 },
  left: { kind: 'axis', index: 0, direction: -1 },
  right: { kind: 'axis', index: 0, direction: 1 },
  handbrake: { kind: 'button', index: 0 },
  interact: { kind: 'button', index: 3 },
  map: { kind: 'button', index: 8 },
  pause: { kind: 'button', index: 9 },
};

/**
 * Escape always pauses and always backs out of a screen, whatever the bindings say, so a player
 * can never lock themselves out of the menus. It can't be given to another action.
 */
export const RESERVED_KEY = 'Escape';
/**
 * Keys that can't be bound: Escape (reserved), Tab (it moves focus through the menus), and the
 * modifiers, which the game sets aside so browser shortcuts (Ctrl+R, Alt+Tab) never act as input.
 */
const UNBINDABLE = new Set([
  RESERVED_KEY, 'Tab', 'MetaLeft', 'MetaRight', 'ContextMenu', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
]);

export function canBindKey(code: string): boolean {
  return code.length > 0 && !UNBINDABLE.has(code);
}

/**
 * Give `code` to `action`'s `slot`. A key does one thing: if another action (or this action's
 * other slot) had it, it is taken from there. Unbindable keys leave the bindings unchanged.
 */
export function assignKey(bindings: KeyBindings, action: Action, slot: 0 | 1, code: string): KeyBindings {
  if (!canBindKey(code)) return bindings;
  const next = {} as Record<Action, KeySlots>;
  ACTIONS.forEach((a) => {
    const [first, second] = bindings[a];
    next[a] = [first === code ? null : first, second === code ? null : second];
  });
  const slots = [...next[action]] as [string | null, string | null];
  slots[slot] = code;
  next[action] = slots;
  return next;
}

/** Clear one keyboard slot. */
export function clearKey(bindings: KeyBindings, action: Action, slot: 0 | 1): KeyBindings {
  const slots = [...bindings[action]] as [string | null, string | null];
  slots[slot] = null;
  return { ...bindings, [action]: slots };
}

const samePad = (a: PadControl | null, b: PadControl): boolean =>
  a !== null && a.kind === b.kind && a.index === b.index && (a.kind === 'button' || (b.kind === 'axis' && a.direction === b.direction));

/**
 * Give a gamepad control to `action`. If another action had it, the two swap: that action gets
 * `action`'s old control, so a pad-only player can never lose Pause (or anything else) by remapping.
 */
export function assignPad(bindings: PadBindings, action: Action, control: PadControl): PadBindings {
  const next = {} as Record<Action, PadControl | null>;
  ACTIONS.forEach((a) => (next[a] = samePad(bindings[a], control) ? bindings[action] : bindings[a]));
  next[action] = control;
  return next;
}

/** Whether `bindings` are the standard-layout defaults (the player hasn't remapped the pad). */
export function isDefaultPad(bindings: PadBindings): boolean {
  return ACTIONS.every((a) => {
    const mine = bindings[a];
    const standard = DEFAULT_PAD[a];
    return mine === null ? standard === null : standard !== null && samePad(mine, standard);
  });
}

/** The keys that mean `action` right now (Escape always pauses). */
export function keysFor(bindings: KeyBindings, action: Action): readonly string[] {
  const keys = bindings[action].filter((k): k is string => k !== null);
  return action === 'pause' ? [RESERVED_KEY, ...keys] : keys;
}

/** A key's name as a player reads it: "W", "Up", "Space", "Left Shift". */
export function keyLabel(code: string | null): string {
  if (code === null) return '—';
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return `Num ${code.slice(6)}`;
  if (code.startsWith('Arrow')) return code.slice(5);
  const named: Record<string, string> = {
    Space: 'Space',
    Enter: 'Enter',
    Backspace: 'Backspace',
    ShiftLeft: 'Left Shift',
    ShiftRight: 'Right Shift',
    ControlLeft: 'Left Ctrl',
    ControlRight: 'Right Ctrl',
    AltLeft: 'Left Alt',
    AltRight: 'Right Alt',
    Escape: 'Esc',
  };
  return named[code] ?? code;
}

const PAD_BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L-stick', 'R-stick', 'D-up', 'D-down', 'D-left', 'D-right', 'Home'];
const PAD_AXES = ['Left stick ←/→', 'Left stick ↑/↓', 'Right stick ←/→', 'Right stick ↑/↓'];

/** A gamepad control's name, in the standard (Xbox-style) layout. */
export function padLabel(control: PadControl | null): string {
  if (control === null) return '—';
  if (control.kind === 'button') return PAD_BUTTONS[control.index] ?? `Button ${control.index}`;
  const axis = PAD_AXES[control.index] ?? `Axis ${control.index}`;
  const [minus, plus] = axis.includes('←') ? ['left', 'right'] : axis.includes('↑') ? ['up', 'down'] : ['−', '+'];
  return `${axis.replace(/ [←↑]\/[→↓]$/, '')} ${control.direction < 0 ? minus : plus}`;
}

const isCode = (value: unknown): value is string | null => value === null || (typeof value === 'string' && canBindKey(value));

/** Stored keyboard bindings, checked: anything unreadable falls back to that action's default. */
export function readKeyBindings(raw: unknown): KeyBindings {
  const stored = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const out = {} as Record<Action, KeySlots>;
  ACTIONS.forEach((action) => {
    const value = stored[action];
    out[action] =
      Array.isArray(value) && value.length === 2 && value.every(isCode) ? [value[0] as string | null, value[1] as string | null] : DEFAULT_KEYS[action];
  });
  return out;
}

function readControl(value: unknown): PadControl | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'object') return undefined;
  const v = value as Record<string, unknown>;
  if (!Number.isInteger(v.index) || (v.index as number) < 0 || (v.index as number) > 31) return undefined;
  if (v.kind === 'button') return { kind: 'button', index: v.index as number };
  if (v.kind === 'axis' && (v.direction === 1 || v.direction === -1)) return { kind: 'axis', index: v.index as number, direction: v.direction };
  return undefined;
}

/** Stored gamepad bindings, checked the same way. */
export function readPadBindings(raw: unknown): PadBindings {
  const stored = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const out = {} as Record<Action, PadControl | null>;
  ACTIONS.forEach((action) => {
    const control = readControl(stored[action]);
    out[action] = control === undefined ? DEFAULT_PAD[action] : control;
  });
  return out;
}
