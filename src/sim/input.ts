/**
 * Device-agnostic player input for one tick. The presentation layer maps keyboard,
 * mouse and gamepad onto this shape; the simulation never sees raw devices.
 */
export interface PlayerInput {
  /** 0..1 */
  readonly throttle: number;
  /** 0..1 */
  readonly brake: number;
  /** -1 (left) .. 1 (right) */
  readonly steer: number;
  readonly handbrake: boolean;
  readonly interact: boolean;
}

export const NEUTRAL_INPUT: PlayerInput = Object.freeze({
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  interact: false,
});

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(min, value));
}

/** Input crosses a trust boundary: clamp it rather than let it corrupt the world. */
export function sanitizeInput(input: PlayerInput): PlayerInput {
  return {
    throttle: clamp(input.throttle, 0, 1),
    brake: clamp(input.brake, 0, 1),
    steer: clamp(input.steer, -1, 1),
    handbrake: input.handbrake === true,
    interact: input.interact === true,
  };
}
