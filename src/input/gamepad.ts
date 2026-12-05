import { NEUTRAL_INPUT, type PlayerInput } from '../sim';

/** The parts of the browser Gamepad we use: lets tests pass plain objects. */
export interface GamepadLike {
  readonly connected: boolean;
  readonly mapping: string;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly value: number; readonly pressed: boolean }[];
}

/**
 * W3C "standard" mapping indices. Pads that report another mapping are ignored for now;
 * ticket 18 (settings) adds remapping and a "controller not recognised" notice.
 */
const BUTTON = { a: 0, y: 3, rightBumper: 5, leftTrigger: 6, rightTrigger: 7 } as const;
const AXIS_LEFT_X = 0;
const STICK_DEADZONE = 0.15;
/** Worn triggers rest slightly above zero; without this a parked car would creep. */
const TRIGGER_DEADZONE = 0.05;

export function applyDeadzone(value: number, deadzone = STICK_DEADZONE): number {
  const magnitude = Math.abs(value);
  if (!Number.isFinite(value) || magnitude <= deadzone) return 0;
  return Math.sign(value) * Math.min(1, (magnitude - deadzone) / (1 - deadzone));
}

const buttonValue = (pad: GamepadLike, index: number): number => pad.buttons[index]?.value ?? 0;
const isPressed = (pad: GamepadLike, index: number): boolean => pad.buttons[index]?.pressed ?? false;

export function readGamepad(pad: GamepadLike): PlayerInput {
  if (!pad.connected || pad.mapping !== 'standard') return NEUTRAL_INPUT;
  return {
    throttle: applyDeadzone(buttonValue(pad, BUTTON.rightTrigger), TRIGGER_DEADZONE),
    brake: applyDeadzone(buttonValue(pad, BUTTON.leftTrigger), TRIGGER_DEADZONE),
    steer: applyDeadzone(pad.axes[AXIS_LEFT_X] ?? 0),
    handbrake: isPressed(pad, BUTTON.a) || isPressed(pad, BUTTON.rightBumper),
    interact: isPressed(pad, BUTTON.y),
  };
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

/** Read every connected pad from the browser. */
export function readConnectedGamepads(nav: Navigator): PlayerInput {
  const pads = nav.getGamepads?.() ?? [];
  return combineInputs(pads.filter((p): p is Gamepad => p !== null).map(readGamepad));
}
