import { describe, expect, it } from 'vitest';
import { applyDeadzone, combineInputs, readGamepad, type GamepadLike } from '../../src/input/gamepad';
import { NEUTRAL_INPUT } from '../../src/sim';

function pad(overrides: { axes?: number[]; pressed?: Record<number, number> } = {}): GamepadLike {
  const buttons = Array.from({ length: 17 }, (_, i) => {
    const value = overrides.pressed?.[i] ?? 0;
    return { value, pressed: value > 0.5 };
  });
  return { connected: true, mapping: 'standard', axes: overrides.axes ?? [0, 0, 0, 0], buttons };
}

describe('gamepad input', () => {
  it('ignores stick drift inside the deadzone and rescales outside it', () => {
    expect(applyDeadzone(0.1)).toBe(0);
    expect(applyDeadzone(-0.1)).toBe(0);
    expect(applyDeadzone(1)).toBe(1);
    expect(applyDeadzone(-1)).toBe(-1);
    expect(applyDeadzone(0.6)).toBeGreaterThan(0.4);
    expect(applyDeadzone(0.6)).toBeLessThan(0.6);
  });

  it('maps triggers, stick and buttons onto the same actions as the keyboard', () => {
    const input = readGamepad(pad({ axes: [1, 0, 0, 0], pressed: { 7: 0.8, 6: 0.3, 0: 1, 3: 1 } }));
    expect(input.throttle).toBeCloseTo(0.79, 2);
    expect(input.brake).toBeCloseTo(0.26, 2);
    expect(input).toMatchObject({ steer: 1, handbrake: true, interact: true });
  });

  it('ignores triggers resting just above zero, so a parked car stays parked', () => {
    const input = readGamepad(pad({ pressed: { 7: 0.03, 6: 0.02 } }));
    expect(input.throttle).toBe(0);
    expect(input.brake).toBe(0);
  });

  it('reads nothing from a disconnected or non-standard pad', () => {
    expect(readGamepad({ ...pad({ pressed: { 7: 1 } }), connected: false })).toEqual(NEUTRAL_INPUT);
    expect(readGamepad({ ...pad({ pressed: { 7: 1 } }), mapping: '' })).toEqual(NEUTRAL_INPUT);
  });

  it('combines keyboard and gamepad so either device can drive', () => {
    const keyboard = { ...NEUTRAL_INPUT, throttle: 1, steer: -1 };
    const gamepad = { ...NEUTRAL_INPUT, brake: 0.5, steer: 0.3, handbrake: true };
    expect(combineInputs([keyboard, gamepad])).toEqual({
      throttle: 1,
      brake: 0.5,
      steer: -1,
      handbrake: true,
      interact: false,
    });
  });
});
