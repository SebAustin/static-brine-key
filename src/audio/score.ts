import type { Track } from './tracks';

/**
 * Turns a track into note events, bar by bar. Pure and deterministic: the same track and bar
 * always give the same notes, so the music can be tested without an audio device.
 */
export type Voice = 'kick' | 'snare' | 'hat' | 'bass' | 'pad' | 'stab' | 'lead';

export interface NoteEvent {
  readonly voice: Voice;
  /** When in the bar, in sixteenth steps from its start (fractional when swung). */
  readonly step: number;
  /** How long, in sixteenth steps. */
  readonly length: number;
  /** MIDI note; drums use 0. */
  readonly midi: number;
  /** 0 to 1. */
  readonly velocity: number;
}

/** One pass through a track is this many bars; the arrangement builds and breaks down across it. */
export const LOOP_BARS = 32;
export const STEPS_PER_BAR = 16;

type Section = 'intro' | 'groove' | 'full' | 'breakdown';

/** Intro (pad and hats), groove (bass and drums join), full (the lead joins), breakdown (drums drop out). */
export function sectionOf(bar: number): Section {
  const b = ((bar % LOOP_BARS) + LOOP_BARS) % LOOP_BARS;
  if (b < 4) return 'intro';
  if (b < 16) return 'groove';
  if (b < 28) return 'full';
  return 'breakdown';
}

/** A small seeded generator (mulberry32), local so the audio code depends on nothing else. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Delay the off sixteenths for a shuffle feel. */
const swung = (step: number, swing: number): number => (step % 2 === 1 ? step + swing : step);

/**
 * A four-bar lead phrase: a random walk over the track's scale, landing near the chord's root on
 * each downbeat. Phrase A plays twice around phrase B, so the melody repeats like a written one.
 */
function leadPhrase(track: Track, phrase: 'A' | 'B'): NoteEvent[] {
  const random = rng(track.seed * 7 + (phrase === 'A' ? 1 : 2));
  const events: NoteEvent[] = [];
  let index = Math.floor(track.scale.length / 2);
  for (let bar = 0; bar < 4; bar++) {
    const chord = track.chords[bar % track.chords.length]!;
    for (let eighth = 0; eighth < 8; eighth++) {
      const downbeat = eighth === 0;
      if (!downbeat && random() > track.leadDensity) continue;
      if (downbeat) {
        // The scale note whose pitch class is closest to the chord's root.
        const rootClass = (((chord.root - track.key) % 12) + 12) % 12;
        index = track.scale.reduce((best, degree, i) => (Math.abs((degree % 12) - rootClass) < Math.abs((track.scale[best]! % 12) - rootClass) ? i : best), 0);
      } else {
        const move = Math.floor(random() * 5) - 2;
        index = Math.min(track.scale.length - 1, Math.max(0, index + move));
      }
      const length = random() < 0.3 ? 4 : 2;
      events.push({ voice: 'lead', step: bar * STEPS_PER_BAR + eighth * 2, length, midi: track.key + track.scale[index]!, velocity: downbeat ? 0.8 : 0.55 + random() * 0.2 });
    }
  }
  return events;
}

/** Every note in one bar of a track (bars past the loop wrap around). */
export function barEvents(track: Track, bar: number): NoteEvent[] {
  const section = sectionOf(bar);
  const loopBar = ((bar % LOOP_BARS) + LOOP_BARS) % LOOP_BARS;
  const chord = track.chords[loopBar % track.chords.length]!;
  const events: NoteEvent[] = [];
  const drums = section === 'groove' || section === 'full';

  // Harmony: a held pad, or offbeat stabs.
  const padTones = chord.tones.map((t) => chord.root + 12 + t);
  if (track.sound.stabs) {
    for (const step of [2, 6, 10, 14]) {
      for (const midi of padTones) events.push({ voice: 'stab', step: swung(step, track.swing), length: 1, midi, velocity: 0.5 });
    }
  } else {
    for (const midi of padTones) events.push({ voice: 'pad', step: 0, length: STEPS_PER_BAR, midi, velocity: section === 'intro' ? 0.35 : 0.45 });
  }

  for (let step = 0; step < STEPS_PER_BAR; step++) {
    const at = swung(step, track.swing);
    if (track.hat[step] && section !== 'breakdown') events.push({ voice: 'hat', step: at, length: 1, midi: 0, velocity: step % 4 === 0 ? 0.5 : 0.32 });
    if (!drums) continue;
    if (track.kick[step]) events.push({ voice: 'kick', step: at, length: 1, midi: 0, velocity: 0.9 });
    if (track.snare[step]) events.push({ voice: 'snare', step: at, length: 1, midi: 0, velocity: 0.7 });
    const bass = track.bass[step];
    if (bass !== null && bass !== undefined) events.push({ voice: 'bass', step: at, length: 2, midi: chord.root + bass, velocity: 0.8 });
  }

  if (section === 'full' || section === 'breakdown') {
    // Bars 16-19 and 24-27 play phrase A, 20-23 phrase B; the breakdown echoes A.
    const phraseBar = (loopBar - 16 + 16) % 4;
    const phrase = loopBar >= 20 && loopBar < 24 ? 'B' : 'A';
    for (const note of leadPhrase(track, phrase)) {
      const inBar = note.step - phraseBar * STEPS_PER_BAR;
      if (inBar >= 0 && inBar < STEPS_PER_BAR) events.push({ ...note, step: swung(inBar, track.swing), velocity: section === 'breakdown' ? note.velocity * 0.6 : note.velocity });
    }
  }
  return events;
}

/** Seconds in one bar of a track (four beats). */
export const barSeconds = (track: Track): number => (4 * 60) / track.bpm;
