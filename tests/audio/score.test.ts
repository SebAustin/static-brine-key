import { describe, expect, it } from 'vitest';
import { barEvents, barSeconds, LOOP_BARS, sectionOf, STEPS_PER_BAR } from '../../src/audio/score';
import { TRACKS } from '../../src/audio/tracks';

const whole = (track: (typeof TRACKS)[number]) => Array.from({ length: LOOP_BARS }, (_, bar) => barEvents(track, bar));

describe('The Undertow’s tracks', () => {
  it('has six, each with its own name and a well-formed score', () => {
    expect(TRACKS).toHaveLength(6);
    expect(new Set(TRACKS.map((t) => t.id)).size).toBe(6);
    for (const track of TRACKS) {
      for (const pattern of [track.kick, track.snare, track.hat, track.bass]) expect(pattern).toHaveLength(STEPS_PER_BAR);
      expect(track.chords.length).toBeGreaterThan(0);
      expect(track.bpm).toBeGreaterThanOrEqual(60);
      expect(track.bpm).toBeLessThanOrEqual(140);
    }
  });

  it('plays every note inside its bar and inside a playable range', () => {
    for (const track of TRACKS) {
      for (const bar of whole(track)) {
        for (const note of bar) {
          expect(note.step).toBeGreaterThanOrEqual(0);
          expect(note.step).toBeLessThan(STEPS_PER_BAR);
          expect(note.velocity).toBeGreaterThan(0);
          expect(note.velocity).toBeLessThanOrEqual(1);
          if (note.midi !== 0) {
            expect(note.midi).toBeGreaterThanOrEqual(28);
            expect(note.midi).toBeLessThanOrEqual(96);
          }
        }
      }
    }
  });

  it('builds and breaks down: drums only in the middle, a lead only after the groove', () => {
    expect([0, 4, 16, 28].map(sectionOf)).toEqual(['intro', 'groove', 'full', 'breakdown']);
    for (const track of TRACKS) {
      const bars = whole(track);
      expect(bars[0]!.some((n) => n.voice === 'kick')).toBe(false);
      expect(bars.slice(4, 28).some((bar) => bar.some((n) => n.voice === 'kick'))).toBe(true);
      expect(bars.slice(0, 16).some((bar) => bar.some((n) => n.voice === 'lead'))).toBe(false);
      expect(bars.slice(16, 28).some((bar) => bar.some((n) => n.voice === 'lead'))).toBe(true);
      expect(bars[30]!.some((n) => n.voice === 'kick')).toBe(false);
    }
  });

  it('is the same every play, and the tracks differ from each other', () => {
    for (const track of TRACKS) expect(barEvents(track, 17)).toEqual(barEvents(track, 17));
    expect(barEvents(TRACKS[0]!, 17 + LOOP_BARS)).toEqual(barEvents(TRACKS[0]!, 17));
    const leads = TRACKS.map((t) => JSON.stringify(barEvents(t, 17).filter((n) => n.voice === 'lead').map((n) => n.midi)));
    expect(new Set(leads).size).toBe(TRACKS.length);
  });

  it('runs a loop of one to two minutes per track', () => {
    for (const track of TRACKS) {
      const seconds = barSeconds(track) * LOOP_BARS;
      expect(seconds).toBeGreaterThan(60);
      expect(seconds).toBeLessThan(120);
    }
  });
});
