import { describe, expect, it } from 'vitest';
import { clipUrl, liveUrl, speakLine, type VoiceDeps } from '../../src/audio/voice';
import type { BroadcastLine } from '../../src/broadcast/lines';
import { lineKey } from '../../src/broadcast/voices';

const EXP = 2_000_000_000;
const fixed: BroadcastLine = { speaker: 'dex', text: 'This is Dex Marlow on The Undertow. Back to the music.', sig: 'signed', exp: EXP };
const templated: BroadcastLine = { speaker: 'dex', text: 'The police just lost a red muscle car somewhere in the Marina.', sig: 'signed', exp: EXP };

function deps(overrides: Partial<VoiceDeps> & { live?: 'ok' | 'capped'; clipFails?: boolean } = {}) {
  const fetched: string[] = [];
  const said: string[] = [];
  let refused = 0;
  let blocked = false;
  const d: VoiceDeps = {
    clips: new Set([lineKey(fixed.speaker, fixed.text)]),
    fetchAudio: async (url) => {
      fetched.push(url);
      if (url.startsWith('/api/speech')) return overrides.live === 'capped' ? null : new ArrayBuffer(4);
      return overrides.clipFails ? null : new ArrayBuffer(4);
    },
    play: async () => true,
    browser: async (line) => {
      said.push(line.text);
      return true;
    },
    liveAllowed: () => !blocked,
    onLiveRefused: () => {
      refused += 1;
      blocked = true;
    },
    ...overrides,
  };
  return { d, fetched, said, refused: () => refused };
}

describe('speaking a line', () => {
  it('plays a fixed line from its clip, with no call for live speech', async () => {
    const { d, fetched } = deps();
    expect(await speakLine(fixed, d)).toBe('clip');
    expect(fetched).toEqual([clipUrl(fixed)]);
  });

  it('voices a signed templated line live', async () => {
    const { d, fetched } = deps();
    expect(await speakLine(templated, d)).toBe('live');
    expect(fetched).toEqual([liveUrl({ ...templated, sig: 'signed', exp: EXP })]);
  });

  it('after a cap hit, backs off live speech: the fixed lines play their clips and the rest the browser voice', async () => {
    const capped = deps({ live: 'capped' });
    // The cap refuses a templated line: the browser voice says it, and live speech backs off.
    expect(await speakLine(templated, capped.d)).toBe('browser');
    expect(capped.refused()).toBe(1);
    // A fixed line still plays its clip, and the next templated line doesn't ask the server again.
    expect(await speakLine(fixed, capped.d)).toBe('clip');
    capped.fetched.length = 0;
    expect(await speakLine(templated, capped.d)).toBe('browser');
    expect(capped.fetched).toEqual([]);
  });

  it('tries live speech when a fixed line’s clip can’t be loaded', async () => {
    const { d, fetched } = deps({ clipFails: true });
    expect(await speakLine(fixed, d)).toBe('live');
    expect(fetched).toEqual([clipUrl(fixed), liveUrl({ ...fixed, sig: 'signed', exp: EXP })]);
  });

  it('never asks for live speech without the server’s signature', async () => {
    const { d, fetched, said } = deps();
    const unsigned: BroadcastLine = { speaker: 'anchor', text: 'Something only the browser knows.' };
    expect(await speakLine(unsigned, d)).toBe('browser');
    expect(fetched).toEqual([]);
    expect(said).toEqual([unsigned.text]);
  });

  it('plays nothing once the line was stopped while it loaded', async () => {
    let played = 0;
    let wanted = true;
    const { d, said } = deps({
      fetchAudio: async () => {
        wanted = false; // stop() lands while the clip is loading
        return new ArrayBuffer(4);
      },
      play: async () => {
        played += 1;
        return true;
      },
      wanted: () => wanted,
    });
    expect(await speakLine(fixed, d)).toBe('silent');
    expect(played).toBe(0);
    expect(said).toEqual([]);
  });

  it('is silent when nothing can speak, so subtitles carry it', async () => {
    const { d } = deps({ live: 'capped', play: async () => false, browser: async () => false });
    expect(await speakLine(templated, d)).toBe('silent');
  });
});
