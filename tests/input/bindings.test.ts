import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  assignKey,
  assignPad,
  canBindKey,
  clearKey,
  DEFAULT_KEYS,
  DEFAULT_PAD,
  isDefaultPad,
  keyLabel,
  keysFor,
  padLabel,
  readKeyBindings,
  readPadBindings,
  RESERVED_KEY,
} from '../../src/input/bindings';

describe('key bindings', () => {
  it('give every action a default, with no key doing two things', () => {
    const all = ACTIONS.flatMap((a) => DEFAULT_KEYS[a]).filter((k) => k !== null);
    expect(new Set(all).size).toBe(all.length);
    ACTIONS.forEach((a) => expect(DEFAULT_KEYS[a][0]).not.toBeNull());
  });

  it('move a key to its new action, taking it from wherever it was', () => {
    const next = assignKey(DEFAULT_KEYS, 'interact', 0, 'KeyW');
    expect(next.interact).toEqual(['KeyW', null]);
    expect(next.throttle).toEqual([null, 'ArrowUp']);
    // The rest is untouched, and the original is not changed.
    expect(next.brake).toEqual(DEFAULT_KEYS.brake);
    expect(DEFAULT_KEYS.throttle).toEqual(['KeyW', 'ArrowUp']);
    // Moving a key between an action's own slots leaves one copy.
    expect(assignKey(DEFAULT_KEYS, 'throttle', 1, 'KeyW').throttle).toEqual([null, 'KeyW']);
  });

  it('keep Escape for pause and Tab for the menus', () => {
    expect(canBindKey(RESERVED_KEY)).toBe(false);
    expect(canBindKey('Tab')).toBe(false);
    expect(canBindKey('')).toBe(false);
    // Modifiers are set aside for browser shortcuts: bound, they could never fire.
    expect(['ControlLeft', 'AltRight'].some(canBindKey)).toBe(false);
    expect(canBindKey('ShiftLeft')).toBe(true);
    expect(assignKey(DEFAULT_KEYS, 'map', 0, 'Escape')).toBe(DEFAULT_KEYS);
    expect(keysFor(DEFAULT_KEYS, 'pause')).toEqual(['Escape', 'KeyP']);
    // Even with its own keys cleared, Escape still pauses.
    expect(keysFor(clearKey(DEFAULT_KEYS, 'pause', 0), 'pause')).toEqual(['Escape']);
    expect(keysFor(DEFAULT_KEYS, 'left')).toEqual(['KeyA', 'ArrowLeft']);
  });

  it('name keys the way a player reads them', () => {
    expect(['KeyW', 'ArrowUp', 'Space', 'Digit4', 'Numpad7', 'ShiftLeft', 'F5', null].map(keyLabel)).toEqual([
      'W', 'Up', 'Space', '4', 'Num 7', 'Left Shift', 'F5', '—',
    ]);
  });

  it('read stored bindings safely, defaulting each broken action', () => {
    expect(readKeyBindings(null)).toEqual(DEFAULT_KEYS);
    expect(readKeyBindings({ throttle: [null, null], brake: ['Tab', null], left: ['KeyQ'] })).toEqual({
      ...DEFAULT_KEYS,
      throttle: [null, null],
    });
  });
});

describe('gamepad bindings', () => {
  it('swap controls between actions, so nothing (Pause above all) is left unbound', () => {
    const next = assignPad(DEFAULT_PAD, 'interact', { kind: 'button', index: 9 });
    expect(next.interact).toEqual({ kind: 'button', index: 9 });
    expect(next.pause).toEqual(DEFAULT_PAD.interact);
    // A stick's two directions are different controls.
    const stick = assignPad(DEFAULT_PAD, 'throttle', { kind: 'axis', index: 0, direction: 1 });
    expect(stick.right).toEqual(DEFAULT_PAD.throttle);
    expect(stick.left).toEqual(DEFAULT_PAD.left);
    expect(ACTIONS.every((a) => next[a] !== null)).toBe(true);
  });

  it('know when the pad is still on its standard defaults', () => {
    expect(isDefaultPad(DEFAULT_PAD)).toBe(true);
    expect(isDefaultPad({ ...DEFAULT_PAD })).toBe(true);
    expect(isDefaultPad(assignPad(DEFAULT_PAD, 'map', { kind: 'button', index: 4 }))).toBe(false);
    expect(isDefaultPad({ ...DEFAULT_PAD, map: null })).toBe(false);
  });

  it('name controls in the standard layout', () => {
    expect(padLabel(DEFAULT_PAD.throttle)).toBe('RT');
    expect(padLabel(DEFAULT_PAD.left)).toBe('Left stick left');
    expect(padLabel({ kind: 'axis', index: 3, direction: 1 })).toBe('Right stick down');
    expect(padLabel({ kind: 'axis', index: 7, direction: -1 })).toBe('Axis 7 −');
    expect(padLabel({ kind: 'button', index: 20 })).toBe('Button 20');
    expect(padLabel(null)).toBe('—');
  });

  it('read stored controls safely', () => {
    expect(readPadBindings('nonsense')).toEqual(DEFAULT_PAD);
    expect(readPadBindings({ map: null, pause: { kind: 'button', index: 99 }, left: { kind: 'axis', index: 2, direction: -1 } })).toEqual({
      ...DEFAULT_PAD,
      map: null,
      left: { kind: 'axis', index: 2, direction: -1 },
    });
  });
});
