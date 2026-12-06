/**
 * The Undertow's music: six original tracks, composed as data and played by the synthesiser in
 * `music.ts`. Nothing is sampled or generated from someone else's recording, so the tracks are
 * the project's own (MIT, see ASSETS.md).
 *
 * Each track is a loop of `bars`, one chord per bar. Drum patterns are sixteen steps a bar; the
 * bass line gives, for each step, semitones above the chord's root (or null for a rest). The lead
 * melody is written out by `score.ts` from the track's scale and seed, so it is the same every play.
 */
export interface Chord {
  /** MIDI note of the root, in the bass octave. */
  readonly root: number;
  /** Semitones above the root for the pad voicing. */
  readonly tones: readonly number[];
}

export interface Track {
  readonly id: string;
  readonly title: string;
  readonly bpm: number;
  /** 0 (straight) to 0.33 (heavy shuffle) on the off sixteenths. */
  readonly swing: number;
  readonly chords: readonly Chord[];
  readonly kick: readonly number[];
  readonly snare: readonly number[];
  readonly hat: readonly number[];
  readonly bass: readonly (number | null)[];
  /** Scale degrees (semitones above the key note) the lead may use. */
  readonly scale: readonly number[];
  /** MIDI note the lead's scale is built on. */
  readonly key: number;
  /** Seed for the lead melody. */
  readonly seed: number;
  /** How busy the lead is: the chance of a note on each eighth. */
  readonly leadDensity: number;
  readonly sound: {
    readonly lead: OscillatorType;
    /** Low-pass cut-off of the pad, in Hz: lower is darker. */
    readonly padCutoff: number;
    /** Offbeat chord stabs instead of a held pad (dub, bossa). */
    readonly stabs: boolean;
  };
}

const m7 = [0, 3, 7, 10];
const maj7 = [0, 4, 7, 11];
const dom7 = [0, 4, 7, 10];
const minor = [0, 3, 7, 12];
const major = [0, 4, 7, 12];
const m9 = [0, 3, 7, 10, 14];

const MINOR_PENTATONIC = [0, 3, 5, 7, 10, 12, 15];
const DORIAN = [0, 2, 3, 5, 7, 9, 10, 12];
const MAJOR_PENTATONIC = [0, 2, 4, 7, 9, 12, 14];

const steps = (...on: number[]): number[] => Array.from({ length: 16 }, (_, i) => (on.includes(i) ? 1 : 0));

export const TRACKS: readonly Track[] = [
  {
    id: 'salt-line',
    title: 'Salt Line',
    bpm: 84,
    swing: 0.18,
    chords: [{ root: 45, tones: m7 }, { root: 41, tones: maj7 }, { root: 38, tones: m7 }, { root: 40, tones: dom7 }],
    kick: steps(0, 7, 10),
    snare: steps(4, 12),
    hat: steps(0, 2, 4, 6, 8, 10, 12, 14),
    bass: [0, null, null, 0, null, null, 7, null, 0, null, null, null, 10, null, 7, null],
    scale: MINOR_PENTATONIC,
    key: 69,
    seed: 11,
    leadDensity: 0.35,
    sound: { lead: 'triangle', padCutoff: 1400, stabs: false },
  },
  {
    id: 'motel-neon',
    title: 'Motel Neon',
    bpm: 104,
    swing: 0,
    chords: [{ root: 40, tones: minor }, { root: 36, tones: major }, { root: 43, tones: major }, { root: 38, tones: major }],
    kick: steps(0, 4, 8, 12),
    snare: steps(4, 12),
    hat: steps(2, 6, 10, 14),
    bass: [0, 0, 12, 0, 0, 12, 0, 0, 0, 0, 12, 0, 0, 12, 7, 0],
    scale: MINOR_PENTATONIC,
    key: 64,
    seed: 23,
    leadDensity: 0.5,
    sound: { lead: 'sawtooth', padCutoff: 2600, stabs: false },
  },
  {
    id: 'causeway-drift',
    title: 'Causeway Drift',
    bpm: 76,
    swing: 0.1,
    chords: [{ root: 38, tones: minor }, { root: 38, tones: minor }, { root: 43, tones: minor }, { root: 45, tones: dom7 }],
    kick: steps(0, 8),
    snare: steps(8),
    hat: steps(2, 6, 10, 14),
    bass: [0, null, null, null, null, null, 3, 5, 7, null, null, null, 5, null, 3, null],
    scale: DORIAN,
    key: 62,
    seed: 37,
    leadDensity: 0.2,
    sound: { lead: 'sine', padCutoff: 900, stabs: true },
  },
  {
    id: 'low-tide',
    title: 'Low Tide',
    bpm: 120,
    swing: 0.12,
    chords: [{ root: 41, tones: maj7 }, { root: 43, tones: m7 }, { root: 45, tones: m7 }, { root: 46, tones: maj7 }],
    kick: steps(0, 6, 8, 14),
    snare: steps(3, 6, 10, 13),
    hat: steps(0, 2, 4, 6, 8, 10, 12, 14),
    bass: [0, null, null, 7, 7, null, null, null, 0, null, null, 7, 7, null, null, null],
    scale: MAJOR_PENTATONIC,
    key: 65,
    seed: 41,
    leadDensity: 0.3,
    sound: { lead: 'triangle', padCutoff: 2000, stabs: true },
  },
  {
    id: 'backroads-static',
    title: 'Backroads Static',
    bpm: 96,
    swing: 0.22,
    chords: [{ root: 43, tones: m7 }, { root: 43, tones: m7 }, { root: 36, tones: m7 }, { root: 38, tones: dom7 }],
    kick: steps(0, 3, 8, 11),
    snare: steps(4, 12, 15),
    hat: steps(0, 1, 2, 4, 6, 8, 9, 10, 12, 14),
    bass: [0, null, 12, 0, null, 10, null, 7, 0, null, 12, null, 10, 7, 5, 3],
    scale: MINOR_PENTATONIC,
    key: 67,
    seed: 53,
    leadDensity: 0.45,
    sound: { lead: 'square', padCutoff: 1700, stabs: false },
  },
  {
    id: 'sixty-six-point-six',
    title: 'Sixty-Six Point Six',
    bpm: 70,
    swing: 0,
    chords: [{ root: 36, tones: m9 }, { root: 44, tones: maj7 }, { root: 39, tones: maj7 }, { root: 46, tones: major }],
    kick: steps(0, 10),
    snare: steps(8),
    hat: steps(4, 12),
    bass: [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, null, null],
    scale: DORIAN,
    key: 60,
    seed: 67,
    leadDensity: 0.15,
    sound: { lead: 'sine', padCutoff: 1100, stabs: false },
  },
];
