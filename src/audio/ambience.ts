import { SILENT, type AmbientMix } from './ambient-mix';
import { gainFor, mixer } from './mixer';

/**
 * Brine Key's ambient sound bed, synthesised in the browser like the music: surf, wind, the hum of
 * distant traffic and night insects are shaped noise that plays all the time, each at the level
 * `ambientMix` asks for; gulls and a ship's horn are short calls scheduled now and then. Everything
 * runs through one filter that closes when Rosa is inside a vehicle.
 *
 * Browsers only start audio after the player does something, so `start()` is called on her first
 * key press or click.
 */
export interface Ambience {
  /** Begin playing (call from a user gesture). Safe to call again. */
  start(): void;
  /** Move toward this mix; levels glide, so a change never clicks. */
  set(mix: AmbientMix): void;
  /** Hold everything (the pause menu, a hidden tab) or carry on. */
  pause(on: boolean): void;
  dispose(): void;
}

/** The whole bed sits well under the music and the voices. */
const BED_LEVEL = 0.55;
/** Seconds for a level to settle after a change: a cross-fade, not a cut. */
const GLIDE = 0.8;
const OPEN_AIR_HZ = 16000;
const IN_A_CAR_HZ = 750;
/** Seconds between gull calls and between horn blasts when each is at full level (longer when quieter). */
const GULL_GAP = [7, 16] as const;
const HORN_GAP = [70, 150] as const;
const TICK_MS = 500;

const between = ([low, high]: readonly [number, number]): number => low + Math.random() * (high - low);

export function createAmbience(): Ambience {
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let cabin: BiquadFilterNode | null = null;
  let voices: Record<'surf' | 'wind' | 'traffic' | 'insects' | 'rain', GainNode> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let mix: AmbientMix = SILENT;
  let paused = false;
  let nextGull = 0;
  let nextHorn = 0;

  const bedLevel = (): number => BED_LEVEL * gainFor(mixer.volumes.ambience);
  const stopListening = mixer.onChange(() => {
    if (context && master) master.gain.setTargetAtTime(bedLevel(), context.currentTime, 0.05);
  });

  /** Noise that loops for ever through `filter`, at a level of its own. */
  const bed = (ctx: AudioContext, noise: AudioBuffer, filter: BiquadFilterNode, out: AudioNode): GainNode => {
    const source = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true });
    const level = new GainNode(ctx, { gain: 0 });
    source.connect(filter).connect(level).connect(out);
    // Each voice starts somewhere different in the noise, so they never line up.
    source.start(0, Math.random() * noise.duration);
    return level;
  };

  /** A slow wobble on `param`: `depth` either side of where it rests, once every `seconds`. */
  const sway = (ctx: AudioContext, param: AudioParam, seconds: number, depth: number): void => {
    const lfo = new OscillatorNode(ctx, { type: 'sine', frequency: 1 / seconds });
    lfo.connect(new GainNode(ctx, { gain: depth })).connect(param);
    lfo.start();
  };

  const build = (ctx: AudioContext): void => {
    master = new GainNode(ctx, { gain: bedLevel() });
    cabin = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: OPEN_AIR_HZ, Q: 0.3 });
    cabin.connect(master).connect(ctx.destination);
    // Four seconds of noise, long enough that the loop is not heard as a rhythm.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < samples.length; i++) {
      // Smoothed a little (brown-ish): raw white noise hisses rather than rumbles.
      last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04;
      samples[i] = last * 6;
    }
    // The insects need the top end the smoothing took away: plain white noise for them.
    const hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const bright = hiss.getChannelData(0);
    for (let i = 0; i < bright.length; i++) bright[i] = Math.random() * 2 - 1;

    // Surf: a low wash that swells and falls like waves, two swells of different lengths so no two waves match.
    const wash = new GainNode(ctx, { gain: 0.6 });
    wash.connect(cabin);
    sway(ctx, wash.gain, 7.3, 0.3);
    sway(ctx, wash.gain, 11.9, 0.2);
    const surf = bed(ctx, noise, new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 700, Q: 0.4 }), wash);

    // Wind: a band of noise whose pitch wanders, so it gusts.
    const gust = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 420, Q: 0.7 });
    sway(ctx, gust.frequency, 5.1, 160);
    sway(ctx, gust.frequency, 13.7, 110);
    const wind = bed(ctx, noise, gust, cabin);

    // Traffic: a rumble far below everything else.
    const traffic = bed(ctx, noise, new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 220, Q: 0.6 }), cabin);

    // Insects: a thin, bright band, chopped fast like a cicada's rattle, swelling and fading slowly.
    const rattle = new GainNode(ctx, { gain: 0.6 });
    rattle.connect(cabin);
    const chop = new OscillatorNode(ctx, { type: 'square', frequency: 23 });
    chop.connect(new GainNode(ctx, { gain: 0.35 })).connect(rattle.gain);
    chop.start();
    sway(ctx, rattle.gain, 9.4, 0.15);
    const insects = bed(ctx, hiss, new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 5200, Q: 9 }), rattle);

    // Rain: a broad, bright hiss with the very top taken off, so it is a downpour and not static.
    const drops = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 6500, Q: 0.4 });
    drops.connect(cabin);
    const rain = bed(ctx, hiss, new BiquadFilterNode(ctx, { type: 'highpass', frequency: 900, Q: 0.4 }), drops);

    voices = { surf, wind, traffic, insects, rain };
  };

  /** A level that rises and falls away again: one call. */
  const swell = (ctx: AudioContext, at: number, seconds: number, peak: number, attack: number): GainNode => {
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    return gain;
  };

  /** A gull: three or four falling cries, each a little lower than the last. */
  const gull = (ctx: AudioContext, level: number): void => {
    const cries = 3 + Math.floor(Math.random() * 2);
    const pitch = 1500 + Math.random() * 500;
    for (let i = 0; i < cries; i++) {
      const at = ctx.currentTime + 0.05 + i * (0.32 + Math.random() * 0.08);
      const osc = new OscillatorNode(ctx, { type: 'triangle', frequency: pitch * (1 - i * 0.05) });
      // Anchor the glide at the cry's own start, or it would begin from now.
      osc.frequency.setValueAtTime(pitch * (1 - i * 0.05), at);
      osc.frequency.linearRampToValueAtTime(pitch * 1.25, at + 0.06);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.62, at + 0.26);
      osc.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 1800, Q: 1.2 })).connect(swell(ctx, at, 0.28, 0.1 * level, 0.03)).connect(cabin!);
      osc.start(at);
      osc.stop(at + 0.3);
    }
  };

  /** A ship's horn out in the channel: two low notes together, slow to start, far away. */
  const horn = (ctx: AudioContext, level: number): void => {
    const at = ctx.currentTime + 0.05;
    const far = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 420, Q: 0.5 });
    far.connect(swell(ctx, at, 3.2, 0.16 * level, 0.5)).connect(cabin!);
    for (const frequency of [98, 123.5]) {
      const osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency });
      osc.connect(far);
      osc.start(at);
      osc.stop(at + 3.3);
    }
  };

  /** Twice a second: move each level toward the mix, and let a gull or the horn sound if it is due. */
  const tick = (): void => {
    const ctx = context;
    if (!ctx || !voices || !cabin || paused) return;
    const now = ctx.currentTime;
    voices.surf.gain.setTargetAtTime(mix.surf * 0.9, now, GLIDE);
    voices.wind.gain.setTargetAtTime(mix.wind * 0.5, now, GLIDE);
    voices.traffic.gain.setTargetAtTime(mix.traffic * 0.55, now, GLIDE);
    voices.insects.gain.setTargetAtTime(mix.insects * 1.4, now, GLIDE);
    voices.rain.gain.setTargetAtTime(mix.rain * 0.22, now, GLIDE);
    cabin.frequency.setTargetAtTime(OPEN_AIR_HZ + (IN_A_CAR_HZ - OPEN_AIR_HZ) * mix.muffle, now, 0.25);
    if (now >= nextGull) {
      if (mix.gulls > 0.05) gull(ctx, mix.gulls);
      nextGull = now + between(GULL_GAP) / Math.max(0.2, mix.gulls);
    }
    if (now >= nextHorn) {
      if (mix.horn > 0.05) horn(ctx, mix.horn);
      nextHorn = now + between(HORN_GAP) / Math.max(0.2, mix.horn);
    }
  };

  return {
    start() {
      if (!context) {
        context = new AudioContext();
        build(context);
        nextGull = context.currentTime + between(GULL_GAP);
        nextHorn = context.currentTime + between(HORN_GAP) / 3;
        timer = setInterval(tick, TICK_MS);
        tick();
      }
      (paused ? context.suspend() : context.resume()).catch(() => undefined);
    },
    set(next) {
      mix = next;
    },
    pause(on) {
      paused = on;
      if (!context) return;
      (on ? context.suspend() : context.resume()).catch(() => undefined);
    },
    dispose() {
      stopListening();
      if (timer) clearInterval(timer);
      context?.close().catch(() => undefined);
      context = null;
    },
  };
}
