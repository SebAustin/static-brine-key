import { barEvents, barSeconds, LOOP_BARS, STEPS_PER_BAR, type NoteEvent } from './score';
import { gainFor, mixer } from './mixer';
import { TRACKS, type Track } from './tracks';

/**
 * The Undertow on the car radio: plays the tracks in `tracks.ts` through small Web Audio
 * synthesisers, a track at a time, two passes each. Notes are scheduled a little ahead of the
 * audio clock (the usual look-ahead pattern), so timing holds even when a frame is slow.
 *
 * Browsers only start audio after the player does something, so `start()` is called on her first
 * key press or click; until then the radio is silent.
 */
export interface Radio {
  /** Begin playing (call from a user gesture). Safe to call again. */
  start(): void;
  /** Music on or off (Broadcasts are separate). */
  setMusic(on: boolean): void;
  /** Lower the music while Dex talks. */
  duck(on: boolean): void;
  /** A burst of station static: Dex is breaking in. */
  sting(): void;
  /** Hold everything (the pause menu, a hidden tab) or carry on. */
  pause(on: boolean): void;
  /** Called with each track as it starts. */
  onTrack(listener: (track: Track) => void): void;
  dispose(): void;
}

const LOOK_AHEAD_SECONDS = 0.15;
const TICK_MS = 25;
const PASSES_PER_TRACK = 2;
const MUSIC_LEVEL = 0.5;
const DUCKED_LEVEL = 0.18;

const frequency = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

export function createRadio(startTrack = Math.floor(Math.random() * TRACKS.length)): Radio {
  let context: AudioContext | null = null;
  let music: GainNode | null = null;
  let duckGain: GainNode | null = null;
  /** The station sting and any other sound effect: the Effects channel. */
  let effects: GainNode | null = null;
  let paused = false;
  let echo: DelayNode | null = null;
  let noise: AudioBuffer | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let musicOn = true;
  let trackIndex = startTrack % TRACKS.length;
  let bar = 0;
  let nextBarTime = 0;
  const listeners: ((track: Track) => void)[] = [];
  const musicLevel = (): number => (musicOn ? MUSIC_LEVEL * gainFor(mixer.volumes.music) : 0);
  const stopListening = mixer.onChange((volumes) => {
    if (!context || !music || !effects) return;
    music.gain.setTargetAtTime(musicLevel(), context.currentTime, 0.05);
    effects.gain.setTargetAtTime(gainFor(volumes.effects), context.currentTime, 0.05);
  });

  const build = (ctx: AudioContext): void => {
    // Music → duck → a gentle "radio" low-pass → compressor → speakers.
    music = new GainNode(ctx, { gain: musicLevel() });
    effects = new GainNode(ctx, { gain: gainFor(mixer.volumes.effects) });
    effects.connect(ctx.destination);
    duckGain = new GainNode(ctx, { gain: 1 });
    const radioTone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 7000, Q: 0.5 });
    const glue = new DynamicsCompressorNode(ctx, { threshold: -18, ratio: 3 });
    music.connect(duckGain).connect(radioTone).connect(glue).connect(ctx.destination);
    // A feedback echo for the lead.
    echo = new DelayNode(ctx, { delayTime: 0.3 });
    const feedback = new GainNode(ctx, { gain: 0.3 });
    echo.connect(feedback).connect(echo);
    echo.connect(music);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  };

  /** One note through an envelope: quick attack, then a decay to silence by `end`. */
  const envelope = (ctx: AudioContext, at: number, end: number, peak: number, attack = 0.005): GainNode => {
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    return gain;
  };

  const noiseHit = (ctx: AudioContext, at: number, seconds: number, filter: BiquadFilterOptions, peak: number): void => {
    const source = new AudioBufferSourceNode(ctx, { buffer: noise });
    source.connect(new BiquadFilterNode(ctx, filter)).connect(envelope(ctx, at, at + seconds, peak)).connect(music!);
    source.start(at);
    source.stop(at + seconds + 0.05);
  };

  const tone = (ctx: AudioContext, type: OscillatorType, midi: number, at: number, seconds: number, peak: number, cutoff: number, attack = 0.005, detune = 0): OscillatorNode => {
    const osc = new OscillatorNode(ctx, { type, frequency: frequency(midi), detune });
    const out = envelope(ctx, at, at + seconds, peak, attack);
    osc.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: cutoff })).connect(out).connect(music!);
    osc.start(at);
    osc.stop(at + seconds + 0.05);
    return osc;
  };

  const play = (ctx: AudioContext, track: Track, note: NoteEvent, barStart: number): void => {
    const step = barSeconds(track) / STEPS_PER_BAR;
    const at = barStart + note.step * step;
    const seconds = note.length * step;
    const v = note.velocity;
    switch (note.voice) {
      case 'kick': {
        const osc = new OscillatorNode(ctx, { type: 'sine', frequency: 120 });
        osc.frequency.exponentialRampToValueAtTime(42, at + 0.12);
        osc.connect(envelope(ctx, at, at + 0.3, 0.9 * v)).connect(music!);
        osc.start(at);
        osc.stop(at + 0.35);
        break;
      }
      case 'snare':
        noiseHit(ctx, at, 0.16, { type: 'bandpass', frequency: 1800, Q: 0.8 }, 0.45 * v);
        tone(ctx, 'triangle', 55, at, 0.08, 0.2 * v, 2000);
        break;
      case 'hat':
        noiseHit(ctx, at, 0.04, { type: 'highpass', frequency: 7500 }, 0.18 * v);
        break;
      case 'bass':
        tone(ctx, 'sawtooth', note.midi, at, seconds * 0.9, 0.32 * v, 520);
        break;
      case 'pad':
        // Two detuned voices per note, slow in, for warmth.
        tone(ctx, 'sawtooth', note.midi, at, seconds, 0.05 * v, track.sound.padCutoff, 0.4, -7);
        tone(ctx, 'sawtooth', note.midi, at, seconds, 0.05 * v, track.sound.padCutoff, 0.4, 7);
        break;
      case 'stab':
        tone(ctx, 'square', note.midi, at, 0.18, 0.06 * v, track.sound.padCutoff);
        break;
      case 'lead': {
        const osc = tone(ctx, track.sound.lead, note.midi, at, seconds * 0.95, 0.12 * v, 3200, 0.01);
        const send = new GainNode(ctx, { gain: 0.35 });
        osc.connect(send).connect(echo!);
        break;
      }
    }
  };

  const schedule = (): void => {
    const ctx = context;
    if (!ctx || !music) return;
    // After a stall (a long frame, a throttled tab), skip the bars that were missed rather than
    // playing them all at once.
    if (nextBarTime < ctx.currentTime) nextBarTime = ctx.currentTime + 0.05;
    while (nextBarTime < ctx.currentTime + LOOK_AHEAD_SECONDS) {
      if (bar >= LOOP_BARS * PASSES_PER_TRACK) {
        trackIndex = (trackIndex + 1) % TRACKS.length;
        bar = 0;
      }
      const track = TRACKS[trackIndex]!;
      if (bar === 0) listeners.forEach((listener) => listener(track));
      if (musicOn) for (const note of barEvents(track, bar)) play(ctx, track, note, nextBarTime);
      nextBarTime += barSeconds(track);
      bar += 1;
    }
  };

  return {
    start() {
      if (!context) {
        context = new AudioContext();
        build(context);
        nextBarTime = context.currentTime + 0.1;
        timer = setInterval(schedule, TICK_MS);
      }
      if (paused) context.suspend().catch(() => undefined);
      else context.resume().catch(() => undefined);
    },
    setMusic(on) {
      musicOn = on;
      if (context && music) music.gain.setTargetAtTime(musicLevel(), context.currentTime, 0.1);
    },
    pause(on) {
      paused = on;
      if (!context) return;
      // Suspending the audio clock holds the scheduler too: it plans against currentTime.
      (on ? context.suspend() : context.resume()).catch(() => undefined);
    },
    duck(on) {
      if (context && duckGain) duckGain.gain.setTargetAtTime(on ? DUCKED_LEVEL : 1, context.currentTime, 0.15);
    },
    sting() {
      const ctx = context;
      if (!ctx || !effects || !noise) return;
      // Tuning static, then a two-note station chime: KBRN 66.6.
      const at = ctx.currentTime + 0.02;
      const source = new AudioBufferSourceNode(ctx, { buffer: noise });
      const sweep = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 600, Q: 2 });
      sweep.frequency.exponentialRampToValueAtTime(4000, at + 0.5);
      source.connect(sweep).connect(envelope(ctx, at, at + 0.6, 0.25, 0.05)).connect(effects);
      source.start(at);
      source.stop(at + 0.7);
      for (const [midi, offset] of [[76, 0.55], [83, 0.75]] as const) {
        const osc = new OscillatorNode(ctx, { type: 'sine', frequency: frequency(midi) });
        osc.connect(envelope(ctx, at + offset, at + offset + 0.4, 0.15)).connect(effects);
        osc.start(at + offset);
        osc.stop(at + offset + 0.45);
      }
    },
    onTrack(listener) {
      listeners.push(listener);
    },
    dispose() {
      stopListening();
      if (timer) clearInterval(timer);
      void context?.close();
      context = null;
    },
  };
}
