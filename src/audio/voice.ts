import type { BroadcastLine, Speaker } from '../broadcast/lines';
import { gainFor, mixer, speakerChannel } from './mixer';
import { lineKey } from '../broadcast/voices';

/**
 * Speaking a line. Sources are tried cheapest first: the line's pre-recorded clip (fixed lines),
 * then live speech from the server (signed lines only, cached there), then the browser's own
 * speech synthesis, so every line is voiced even with no network and no credit left.
 */
export type VoiceSource = 'clip' | 'live' | 'browser' | 'silent';

export interface VoiceDeps {
  /** Keys of the lines that have a clip (from `public/voice/manifest.json`). */
  readonly clips: ReadonlySet<string>;
  /** Fetch audio bytes, or null on any failure (a refusal, the cap, offline). */
  readonly fetchAudio: (url: string) => Promise<ArrayBuffer | null>;
  /** Play decoded audio to the end; false if it could not be decoded or played. */
  readonly play: (audio: ArrayBuffer, speaker: Speaker) => Promise<boolean>;
  /** Say it with the browser's voice; false if there is none. */
  readonly browser: (line: BroadcastLine) => Promise<boolean>;
  /** Live speech is worth trying now (not backing off after a refusal). */
  readonly liveAllowed?: () => boolean;
  /** Live speech refused or failed: back off for a while. */
  readonly onLiveRefused?: () => void;
  /** Still wanted: false once the line was stopped, so nothing more is tried. */
  readonly wanted?: () => boolean;
}

export const clipUrl = (line: BroadcastLine): string => `/voice/${lineKey(line.speaker, line.text)}.mp3`;
export const liveUrl = (line: BroadcastLine & { sig: string; exp: number }): string =>
  `/api/speech?${new URLSearchParams({ speaker: line.speaker, text: line.text, exp: String(line.exp), sig: line.sig })}`;

/** Speak one line from the first source that works; returns the one used. */
export async function speakLine(line: BroadcastLine, deps: VoiceDeps): Promise<VoiceSource> {
  const wanted = deps.wanted ?? (() => true);
  const tries: [VoiceSource, string][] = [];
  if (deps.clips.has(lineKey(line.speaker, line.text))) tries.push(['clip', clipUrl(line)]);
  if (line.sig && line.exp !== undefined && (deps.liveAllowed?.() ?? true)) tries.push(['live', liveUrl({ ...line, sig: line.sig, exp: line.exp })]);
  for (const [source, url] of tries) {
    const audio = await deps.fetchAudio(url);
    if (!wanted()) return 'silent';
    if (audio && (await deps.play(audio, line.speaker))) return source;
    if (source === 'live') deps.onLiveRefused?.();
  }
  if (!wanted()) return 'silent';
  return (await deps.browser(line)) ? 'browser' : 'silent';
}

/** How each speaker sounds through the browser's synthesiser, so they stay distinct there too. */
const BROWSER_STYLE: Readonly<Record<Speaker, { readonly pitch: number; readonly rate: number; readonly prefer: RegExp }>> = {
  dex: { pitch: 0.75, rate: 0.95, prefer: /male|daniel|fred|david|alex|guy/i },
  anchor: { pitch: 1.05, rate: 1, prefer: /female|samantha|karen|victoria|zira|aria/i },
  reporter: { pitch: 1.1, rate: 1.1, prefer: /male|tom|mark|guy/i },
  rosa: { pitch: 1.15, rate: 1, prefer: /female|samantha|moira|jenny|aria/i },
};

/** Live speech gets this long to arrive before the next source is tried. */
const FETCH_TIMEOUT_MS = 7000;
/** The browser's synthesiser gets this long, plus a little per character, to finish a line. */
const BROWSER_LIMIT_MS = 2000;

export interface Voice {
  /** Unlock audio (call from a user gesture). */
  start(): void;
  speak(line: BroadcastLine): Promise<VoiceSource>;
  /** Stop whatever is playing now. */
  stop(): void;
  /** Hold the line being spoken (the pause menu, a hidden tab) or carry on. */
  pause(on: boolean): void;
}

/** After live speech is refused (the cap, the Gateway's rate limit), clips and the browser carry on for this long. */
const LIVE_BACKOFF_MS = 60_000;
/** A line's gain at full volume, under the mixer's channel. */
const LINE_LEVEL = 0.95;
/** A decoded line gets its own length plus this to finish playing, then the queue moves on. */
const PLAY_MARGIN_MS = 1500;

/** The voice in the browser: Web Audio for clips and live speech (Dex through a radio filter). */
export function createVoice(): Voice {
  let context: AudioContext | null = null;
  let current: AudioBufferSourceNode | null = null;
  /** The line playing now and its channel, so a volume change reaches it mid-sentence. */
  let currentGain: { node: GainNode; speaker: Speaker } | null = null;
  let paused = false;
  mixer.onChange((volumes) => {
    if (context && currentGain) currentGain.node.gain.setTargetAtTime(LINE_LEVEL * gainFor(volumes[speakerChannel(currentGain.speaker)]), context.currentTime, 0.05);
  });
  let clips: ReadonlySet<string> | null = null;
  /** Bumped by stop(): a line from an older generation never starts. */
  let generation = 0;
  let inFlight = new AbortController();
  let liveBlockedUntil = 0;
  let voices: SpeechSynthesisVoice[] = [];
  const loadClips = (): Promise<ReadonlySet<string>> =>
    clips
      ? Promise.resolve(clips)
      : fetch('/voice/manifest.json')
          .then((r) => (r.ok ? r.json() : {}))
          .then((manifest: Record<string, unknown>) => (clips = new Set(Object.keys(manifest))))
          .catch(() => (clips = new Set()));

  const fetchAudio = async (url: string): Promise<ArrayBuffer | null> => {
    try {
      const response = await fetch(url, { signal: AbortSignal.any([inFlight.signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]) });
      return response.ok ? await response.arrayBuffer() : null;
    } catch {
      return null;
    }
  };

  const play = async (audio: ArrayBuffer, speaker: Speaker, mine: number): Promise<boolean> => {
    if (!context || context.state !== 'running') return false;
    try {
      const buffer = await context.decodeAudioData(audio);
      // Stopped while it decoded: it must not start now.
      if (mine !== generation) return false;
      const source = new AudioBufferSourceNode(context, { buffer });
      // Dex is on the radio: band-limit him like a car speaker. Everyone else is in the room.
      const out = speaker === 'dex'
        ? source.connect(new BiquadFilterNode(context, { type: 'highpass', frequency: 280 })).connect(new BiquadFilterNode(context, { type: 'lowpass', frequency: 3800 }))
        : source;
      const level = new GainNode(context, { gain: LINE_LEVEL * gainFor(mixer.volumes[speakerChannel(speaker)]) });
      out.connect(level).connect(context.destination);
      current = source;
      currentGain = { node: level, speaker };
      await new Promise<void>((resolve) => {
        // Never wait past the line's own length: a suspended context would otherwise hold the queue.
        const timer = setTimeout(resolve, buffer.duration * 1000 + PLAY_MARGIN_MS);
        source.onended = () => {
          clearTimeout(timer);
          resolve();
        };
        source.start();
      });
      if (current === source) {
        current = null;
        currentGain = null;
      }
      return true;
    } catch {
      return false;
    }
  };

  const browser = (line: BroadcastLine): Promise<boolean> => {
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    if (!synth) return Promise.resolve(false);
    const style = BROWSER_STYLE[line.speaker];
    const english = (voices.length > 0 ? voices : synth.getVoices()).filter((v) => v.lang.startsWith('en'));
    const utterance = new SpeechSynthesisUtterance(line.text);
    utterance.voice = english.find((v) => style.prefer.test(v.name)) ?? english[0] ?? null;
    utterance.pitch = style.pitch;
    utterance.rate = style.rate;
    // The same curve as the Web Audio path, so loudness doesn't jump between sources.
    utterance.volume = gainFor(mixer.volumes[speakerChannel(line.speaker)]);
    return new Promise((resolve) => {
      // Some browsers never report the end of an utterance: never wait on one for ever.
      const timer = setTimeout(() => {
        // Most of the line was said; don't hold its subtitle up longer still.
        synth.cancel();
        resolve(true);
      }, BROWSER_LIMIT_MS + line.text.length * 90);
      utterance.onend = () => {
        clearTimeout(timer);
        resolve(true);
      };
      utterance.onerror = () => {
        clearTimeout(timer);
        resolve(false);
      };
      synth.speak(utterance);
    });
  };

  return {
    start() {
      if (!context) context = new AudioContext();
      // Made (and so running) behind the pause menu: hold it until the Night resumes.
      if (paused) context.suspend().catch(() => undefined);
      else context.resume().catch(() => undefined);
      void loadClips();
      // Chrome lists its voices only after this event: keep the list for distinct speakers.
      const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
      if (synth && voices.length === 0) {
        voices = synth.getVoices();
        synth.addEventListener?.('voiceschanged', () => (voices = synth.getVoices()));
      }
    },
    async speak(line) {
      // Paused: say nothing at all (not even through the browser's voice); the subtitle carries it.
      if (!context || paused) return 'silent';
      const mine = generation;
      return speakLine(line, {
        clips: await loadClips(),
        fetchAudio,
        play: (audio, speaker) => play(audio, speaker, mine),
        browser: (l) => (mine === generation ? browser(l) : Promise.resolve(false)),
        wanted: () => mine === generation,
        liveAllowed: () => Date.now() >= liveBlockedUntil,
        onLiveRefused: () => (liveBlockedUntil = Date.now() + LIVE_BACKOFF_MS),
      });
    },
    stop() {
      generation += 1;
      inFlight.abort();
      inFlight = new AbortController();
      try {
        current?.stop();
      } catch {
        // Already stopped.
      }
      current = null;
      currentGain = null;
      if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    },
    pause(on) {
      // The line being spoken is cut, not held: its timeout runs on while paused, so holding it
      // would let it overlap the next line after the pause.
      if (on) this.stop();
      paused = on;
      if (context) (on ? context.suspend() : context.resume()).catch(() => undefined);
    },
  };
}
