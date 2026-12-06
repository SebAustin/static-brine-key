import { describe, expect, it } from 'vitest';
import { createKeyboardInput } from '../../src/input/keyboard';

type Listener = (event: unknown) => void;

/** Just enough of a window for the keyboard: listeners, and a document that stays visible. */
function fakeWindow() {
  const listeners = new Map<string, Listener[]>();
  const target = {
    document: { visibilityState: 'visible', addEventListener: () => undefined, removeEventListener: () => undefined },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, [...(listeners.get(type) ?? []), listener]),
    removeEventListener: () => undefined,
  };
  const fire = (type: string, event: unknown) => (listeners.get(type) ?? []).forEach((listener) => listener(event));
  return { target: target as unknown as Window, fire };
}

/** An element whose closest() answers as a focused button would, on a showing or hidden screen. */
const button = (onHiddenScreen: boolean) => ({
  closest: (selector: string) => (selector === '[hidden]' ? (onHiddenScreen ? {} : null) : {}),
});

function keydown(code: string, target: unknown) {
  let prevented = false;
  return {
    event: { code, target, repeat: false, metaKey: false, ctrlKey: false, altKey: false, preventDefault: () => (prevented = true) },
    prevented: () => prevented,
  };
}

describe('keyboard input', () => {
  it('holds Space as the handbrake while driving', () => {
    const { target, fire } = fakeWindow();
    const keyboard = createKeyboardInput(target);
    const press = keydown('Space', null);
    fire('keydown', press.event);
    expect(press.prevented()).toBe(true);
    expect(keyboard.read().handbrake).toBe(true);
  });

  it('leaves Space to a focused button on a showing screen (the Dawn News, the summary)', () => {
    const { target, fire } = fakeWindow();
    const keyboard = createKeyboardInput(target);
    const press = keydown('Space', button(false));
    fire('keydown', press.event);
    expect(press.prevented()).toBe(false);
    expect(keyboard.read().handbrake).toBe(false);
  });

  it('still drives when a button left focused sits on a hidden screen', () => {
    const { target, fire } = fakeWindow();
    const keyboard = createKeyboardInput(target);
    const press = keydown('KeyW', button(true));
    fire('keydown', press.event);
    expect(press.prevented()).toBe(true);
    expect(keyboard.read().throttle).toBeGreaterThan(0);
  });
});
