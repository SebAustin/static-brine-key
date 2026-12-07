import { describe, expect, it } from 'vitest';
import { decide, keyIntent, padIntent, type KeyFacts, type NightScreen } from '../../src/app/night-controls';
import { DEFAULT_KEYS, assignKey } from '../../src/input/bindings';

const playing: NightScreen = { paused: false, settingsOpen: false, screenOpen: false, fullMapOpen: false };
const paused: NightScreen = { ...playing, paused: true };

const key = (code: string, more: Partial<KeyFacts> = {}): KeyFacts => ({ code, repeat: false, modifier: false, timeStamp: 100, ...more });
const intentOf = (code: string, more: Partial<KeyFacts> = {}, keys = DEFAULT_KEYS) => keyIntent(key(code, more), keys, 50);

describe('keyIntent: which keys mean something to the Night', () => {
  it('reads Escape, the pause and map keys, and Tab', () => {
    expect(intentOf('Escape')).toBe('escape');
    expect(intentOf('KeyP')).toBe('pause');
    expect(intentOf('KeyM')).toBe('map');
    expect(intentOf('Tab')).toBe('tab');
    expect(intentOf('KeyW')).toBeNull();
  });

  it('follows remapped keys', () => {
    const keys = assignKey(assignKey(DEFAULT_KEYS, 'pause', 0, 'KeyQ'), 'map', 1, 'KeyN');
    expect(intentOf('KeyQ', {}, keys)).toBe('pause');
    expect(intentOf('KeyP', {}, keys)).toBeNull();
    expect(intentOf('KeyN', {}, keys)).toBe('map');
    expect(intentOf('KeyM', {}, keys)).toBe('map');
  });

  it('ignores a key pressed before the Night began (the Escape that skipped the intro)', () => {
    expect(keyIntent(key('Escape', { timeStamp: 49 }), DEFAULT_KEYS, 50)).toBeNull();
    expect(keyIntent(key('Escape', { timeStamp: 50 }), DEFAULT_KEYS, 50)).toBe('escape');
  });

  it('ignores held-down repeats and modifier chords, except Tab, which keeps moving focus', () => {
    expect(intentOf('KeyP', { repeat: true })).toBeNull();
    expect(intentOf('Escape', { modifier: true })).toBeNull();
    expect(intentOf('KeyM', { modifier: true })).toBeNull();
    expect(intentOf('Tab', { repeat: true })).toBe('tab');
    expect(intentOf('Tab', { modifier: true })).toBe('tab');
  });
});

describe('decide: what an intent does to the Night', () => {
  it('pauses on Escape or the pause button, and says why', () => {
    expect(decide(playing, 'escape')).toEqual({ kind: 'pause', reason: 'The Night is on hold.' });
    expect(decide(playing, 'pause')).toEqual({ kind: 'pause', reason: 'The Night is on hold.' });
  });

  it('pauses when the tab is hidden, with its own reason, but only once', () => {
    expect(decide(playing, 'hidden')).toEqual({ kind: 'pause', reason: 'Paused while you were away.' });
    expect(decide(paused, 'hidden')).toEqual({ kind: 'ignore' });
    expect(decide({ ...paused, settingsOpen: true }, 'hidden')).toEqual({ kind: 'ignore' });
    // A summary on screen doesn't stop a hidden tab pausing the Night.
    expect(decide({ ...playing, screenOpen: true }, 'hidden')).toEqual({ kind: 'pause', reason: 'Paused while you were away.' });
  });

  it('resumes on Escape or the pause button while paused; the map key does nothing then', () => {
    expect(decide(paused, 'escape')).toEqual({ kind: 'resume' });
    expect(decide(paused, 'pause')).toEqual({ kind: 'resume' });
    expect(decide(paused, 'map')).toEqual({ kind: 'ignore' });
    expect(decide({ ...paused, fullMapOpen: true }, 'map')).toEqual({ kind: 'ignore' });
  });

  it('keeps Tab inside the pause menu, and leaves it alone during play', () => {
    expect(decide(paused, 'tab')).toEqual({ kind: 'trap-tab' });
    expect(decide(playing, 'tab')).toEqual({ kind: 'ignore' });
  });

  it('toggles the map; Escape closes an open map before it would pause', () => {
    expect(decide(playing, 'map')).toEqual({ kind: 'toggle-map' });
    expect(decide({ ...playing, fullMapOpen: true }, 'escape')).toEqual({ kind: 'toggle-map' });
    expect(decide({ ...playing, fullMapOpen: true }, 'pause')).toEqual({ kind: 'pause', reason: 'The Night is on hold.' });
  });

  it('leaves every key to the settings screen while it is open', () => {
    const settings = { ...paused, settingsOpen: true };
    for (const intent of ['escape', 'pause', 'map', 'tab'] as const) expect(decide(settings, intent)).toEqual({ kind: 'ignore' });
  });

  it('leaves the map and pause keys to a screen (summary, ending) while one is up', () => {
    const screen = { ...playing, screenOpen: true };
    for (const intent of ['escape', 'pause', 'map', 'tab'] as const) expect(decide(screen, intent)).toEqual({ kind: 'ignore' });
  });
});

describe('padIntent: gamepad buttons count once per press, one per frame', () => {
  it('reports a button only on the frame it went down', () => {
    expect(padIntent(new Set(), new Set(['pause']))).toBe('pause');
    expect(padIntent(new Set(['pause']), new Set(['pause']))).toBeNull();
    expect(padIntent(new Set(['pause']), new Set(['pause', 'map']))).toBe('map');
    expect(padIntent(new Set(['pause', 'map']), new Set())).toBeNull();
  });

  it('lets Start win when Start and Back go down together, so a resume never also opens the map', () => {
    expect(padIntent(new Set(), new Set(['map', 'pause']))).toBe('pause');
  });

  it('ignores the driving controls', () => {
    expect(padIntent(new Set(), new Set(['throttle', 'interact']))).toBeNull();
  });
});
