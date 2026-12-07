import { NEUTRAL_INPUT, type PlayerInput } from '../sim';
import { DEFAULT_PAD, isDefaultPad, type Action, type PadBindings, type PadControl } from './bindings';

/** The parts of the browser Gamepad we use: lets tests pass plain objects. */
export interface GamepadLike {
  readonly connected: boolean;
  readonly mapping: string;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly value: number; readonly pressed: boolean }[];
}

/** A button or stick held at least this far counts as pressed (for on/off actions and remapping). */
export const PRESS_THRESHOLD = 0.5;
const STICK_DEADZONE = 0.15;
/** Worn triggers rest slightly above zero; without this a parked car would creep. */
const TRIGGER_DEADZONE = 0.05;

export function applyDeadzone(value: number, deadzone = STICK_DEADZONE): number {
  const magnitude = Math.abs(value);
  if (!Number.isFinite(value) || magnitude <= deadzone) return 0;
  return Math.sign(value) * Math.min(1, (magnitude - deadzone) / (1 - deadzone));
}

/** How far `control` is held, 0..1, past its deadzone (a stick only counts in its own direction). */
export function controlValue(pad: GamepadLike, control: PadControl | null): number {
  if (!control) return 0;
  if (control.kind === 'button') {
    const button = pad.buttons[control.index];
    // Analogue triggers report how far they are pulled; some pads report a digital button as
    // pressed with no value at all.
    const value = !button ? 0 : button.value > 0 ? button.value : button.pressed ? 1 : 0;
    return applyDeadzone(value, TRIGGER_DEADZONE);
  }
  return Math.max(0, applyDeadzone((pad.axes[control.index] ?? 0) * control.direction));
}

/**
 * Whether to read `pad` at all. A pad that doesn't report the standard layout (a flight stick, a
 * pad whose triggers rest at -1) would steer or accelerate by itself under the default bindings,
 * so it is read only once the player has remapped the controls for it.
 */
export function usable(pad: GamepadLike | null, bindings: PadBindings): pad is GamepadLike {
  return pad !== null && pad.connected && (pad.mapping === 'standard' || !isDefaultPad(bindings));
}

/** The pad's input through the player's bindings. */
export function readGamepad(pad: GamepadLike, bindings: PadBindings = DEFAULT_PAD): PlayerInput {
  if (!usable(pad, bindings)) return NEUTRAL_INPUT;
  const value = (action: Action): number => controlValue(pad, bindings[action]);
  return {
    throttle: value('throttle'),
    brake: value('brake'),
    steer: value('right') - value('left'),
    handbrake: value('handbrake') >= PRESS_THRESHOLD,
    interact: value('interact') >= PRESS_THRESHOLD,
  };
}

/** Whether any connected pad holds `action` (the map and pause, read by the page). */
export function padHolds(pads: readonly (GamepadLike | null)[], bindings: PadBindings, action: Action): boolean {
  return pads.some((pad) => usable(pad, bindings) && controlValue(pad, bindings[action]) >= PRESS_THRESHOLD);
}

/** How far a stick must move from where it rests to count as pushed, when remapping. */
const AXIS_PUSH = 0.7;

/** Where each pad's axes are now: a remap measures stick pushes from here. */
export function restingAxes(pads: readonly (GamepadLike | null)[]): readonly (readonly number[])[] {
  return pads.map((pad) => (pad?.connected ? [...pad.axes] : []));
}

/**
 * The first control held on any pad (for remapping): a button pressed, or a stick pushed well
 * away from where it rested (`rest`; an axis that rests at -1, like some triggers, isn't "held").
 * Null when nothing is.
 */
export function firstHeld(pads: readonly (GamepadLike | null)[], rest: readonly (readonly number[])[] = []): PadControl | null {
  for (const [p, pad] of pads.entries()) {
    if (!pad?.connected) continue;
    const button = pad.buttons.findIndex((b) => b.pressed || b.value >= PRESS_THRESHOLD);
    if (button >= 0) return { kind: 'button', index: button };
    const moved = pad.axes.map((a, i) => a - (rest[p]?.[i] ?? 0));
    const axis = moved.findIndex((m) => Math.abs(m) >= AXIS_PUSH);
    if (axis >= 0) return { kind: 'axis', index: axis, direction: moved[axis]! > 0 ? 1 : -1 };
  }
  return null;
}

/** Merge several devices: the strongest analogue value wins, any pressed button counts. */
export function combineInputs(inputs: readonly PlayerInput[]): PlayerInput {
  const strongest = (pick: (input: PlayerInput) => number): number =>
    inputs.reduce((best, input) => (Math.abs(pick(input)) > Math.abs(best) ? pick(input) : best), 0);
  return {
    throttle: strongest((i) => i.throttle),
    brake: strongest((i) => i.brake),
    steer: strongest((i) => i.steer),
    handbrake: inputs.some((i) => i.handbrake),
    interact: inputs.some((i) => i.interact),
  };
}

/** Every pad the browser knows of (some slots may be empty). */
export function connectedPads(nav: Navigator): readonly (Gamepad | null)[] {
  return nav.getGamepads?.() ?? [];
}

/** Read every connected pad from the browser, through the bindings. */
export function readConnectedGamepads(nav: Navigator, bindings: PadBindings = DEFAULT_PAD): PlayerInput {
  return combineInputs(connectedPads(nav).filter((p): p is Gamepad => usable(p, bindings)).map((pad) => readGamepad(pad, bindings)));
}
