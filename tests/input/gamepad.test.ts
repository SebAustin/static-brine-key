import { describe, expect, it } from 'vitest';
import { applyDeadzone, combineInputs, controlValue, firstHeld, padHolds, readGamepad, restingAxes, type GamepadLike } from '../../src/input/gamepad';
import { assignPad, DEFAULT_PAD } from '../../src/input/bindings';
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

  it('reads nothing from a disconnected pad, nor from a non-standard one until the player remaps it', () => {
    expect(readGamepad({ ...pad({ pressed: { 7: 1 } }), connected: false })).toEqual(NEUTRAL_INPUT);
    // A pad whose layout is unknown (here a trigger resting at -1 on axis 1) must not drive by itself.
    const odd = { ...pad({ axes: [0, -1, 0, 0], pressed: { 7: 1 } }), mapping: '' };
    expect(readGamepad(odd)).toEqual(NEUTRAL_INPUT);
    expect(padHolds([odd], DEFAULT_PAD, 'throttle')).toBe(false);
    // Once remapped, it is read through the player's bindings.
    const remapped = assignPad(DEFAULT_PAD, 'throttle', { kind: 'axis', index: 1, direction: 1 });
    expect(readGamepad({ ...odd, axes: [0, 1, 0, 0] }, remapped).throttle).toBe(1);
  });

  it('follows remapped controls: a button for the throttle, the right stick to steer', () => {
    let bindings = assignPad(DEFAULT_PAD, 'throttle', { kind: 'button', index: 0 });
    bindings = assignPad(bindings, 'right', { kind: 'axis', index: 2, direction: 1 });
    bindings = assignPad(bindings, 'left', { kind: 'axis', index: 2, direction: -1 });
    // A (button 0) was the handbrake: taking it for the throttle gives the handbrake RT, a swap.
    expect(bindings.handbrake).toEqual({ kind: 'button', index: 7 });
    const input = readGamepad(pad({ axes: [1, 0, -1, 0], pressed: { 0: 1 } }), bindings);
    expect(input).toMatchObject({ throttle: 1, steer: -1, handbrake: false });
  });

  it('counts a digital button with no value as fully pressed, and a stick only in its own direction', () => {
    const digital: GamepadLike = { ...pad(), buttons: [{ value: 0, pressed: true }] };
    expect(controlValue(digital, { kind: 'button', index: 0 })).toBe(1);
    expect(controlValue(pad({ axes: [-1, 0, 0, 0] }), { kind: 'axis', index: 0, direction: 1 })).toBe(0);
    expect(controlValue(pad(), null)).toBe(0);
  });

  it('finds the first control held, for remapping, and reads page actions like pause', () => {
    expect(firstHeld([null, pad()])).toBeNull();
    expect(firstHeld([pad({ pressed: { 9: 1 } })])).toEqual({ kind: 'button', index: 9 });
    expect(firstHeld([pad({ axes: [0, 0, 0, -0.9] })])).toEqual({ kind: 'axis', index: 3, direction: -1 });
    // An axis resting at -1 (a trigger on some pads) is only "held" once it moves from its rest.
    const resting = pad({ axes: [0, -1, 0, 0] });
    const rest = restingAxes([resting]);
    expect(firstHeld([resting], rest)).toBeNull();
    expect(firstHeld([pad({ axes: [0, 0.2, 0, 0] })], rest)).toEqual({ kind: 'axis', index: 1, direction: 1 });
    expect(padHolds([pad({ pressed: { 9: 1 } })], DEFAULT_PAD, 'pause')).toBe(true);
    expect(padHolds([pad({ pressed: { 9: 1 } }), null], DEFAULT_PAD, 'map')).toBe(false);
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
