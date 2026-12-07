import { describe, expect, it } from 'vitest';
import { DEFAULT_VOLUMES } from '../../src/app/settings';
import { createMixer, gainFor, speakerChannel } from '../../src/audio/mixer';

describe('the mixer', () => {
  it('puts Rosa on her own channel and every Broadcast voice on the Broadcasts channel', () => {
    expect(speakerChannel('rosa')).toBe('rosa');
    expect(['dex', 'anchor', 'reporter'].map((s) => speakerChannel(s as 'dex'))).toEqual(['broadcasts', 'broadcasts', 'broadcasts']);
  });

  it('turns slider positions into gains that rise slowly at first, and clamps nonsense', () => {
    expect(gainFor(0)).toBe(0);
    expect(gainFor(1)).toBe(1);
    expect(gainFor(0.5)).toBeCloseTo(0.25);
    expect(gainFor(2)).toBe(1);
    expect(gainFor(-1)).toBe(0);
    expect(gainFor(Number.NaN)).toBe(0);
  });

  it('tells everything playing about a change, until it stops listening', () => {
    const mixer = createMixer();
    const heard: number[] = [];
    const stop = mixer.onChange((v) => heard.push(v.music));
    mixer.set({ ...DEFAULT_VOLUMES, music: 0.2 });
    stop();
    mixer.set({ ...DEFAULT_VOLUMES, music: 0.9 });
    expect(heard).toEqual([0.2]);
    expect(mixer.volumes.music).toBe(0.9);
  });
});
