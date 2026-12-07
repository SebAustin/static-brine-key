import type { BroadcastFacts, BroadcastLine } from './lines.js';
import { localDetail } from './setting.js';

/**
 * Pre-written Dawn News: what airs when the model is off, slow, over its cap or rejected. Lines are
 * chosen by the kinds of Incident the Night had and filled from the facts, so the fallback still
 * talks about what she actually did. Choices depend only on the facts (no randomness), so the same
 * Night always gets the same fallback.
 */
const pick = <T>(options: readonly T[], salt: number): T => options[Math.abs(salt) % options.length]!;

function storyLines(f: BroadcastFacts, salt: number): string[] {
  // Each line uses its own Incident's place and car, not the Night's in general.
  const at = (kind: keyof BroadcastFacts['first']) => f.first[kind]?.where ?? f.districts[0] ?? 'the island';
  const car = (kind: keyof BroadcastFacts['first']) => {
    const v = f.first[kind]?.vehicle ?? f.vehicle;
    return v ? `a ${v}` : 'a car nobody can quite describe';
  };
  /** ", along the seawall": a local detail for that Incident's District, or nothing. */
  const near = (kind: keyof BroadcastFacts['first']) => {
    // A different detail for each kind of Incident, so one District's news does not repeat a phrase.
    const detail = localDetail(f.first[kind]?.where ?? null, salt + Object.keys(f.counts).indexOf(kind));
    return detail ? `, ${detail}` : '';
  };
  const lines: string[] = [];
  if (f.counts.arrest > 0) {
    lines.push(pick([
      `Police report an arrest overnight after a pursuit through ${at('arrest')}${near('arrest')}. The driver was fined and released before sunrise.`,
      `Officers boxed in ${car('arrest')} in ${at('arrest')} last night. A fine was paid. Nobody is saying much else.`,
    ], salt));
  }
  if (f.counts['job-completed'] > 0) {
    lines.push(pick([
      `Sources describe a busy night for certain unlicensed couriers. Something left ${at('job-completed')} in a hurry and did not come back.`,
      `Residents of ${at('job-completed')} report a car that came, went, and was never seen leaving. Make of that what you will.`,
    ], salt + 1));
  }
  if (f.counts['crew-collected'] > 0) {
    lines.push(`An alarm sounded in ${at('crew-collected')} overnight${near('crew-collected')}. Witnesses saw people pile into ${car('crew-collected')} and vanish.`);
  }
  if (f.counts['vehicle-taken'] > 0) {
    lines.push(pick([
      `Car owners in ${at('vehicle-taken')}, check your driveways: ${car('vehicle-taken')} was taken overnight, and police want a word with whoever took it.`,
      `Another car-theft report this morning: ${car('vehicle-taken')}, last seen in ${at('vehicle-taken')}${f.first['vehicle-taken']?.outfit ? `, driven by someone in a ${f.first['vehicle-taken'].outfit}` : ''}.`,
    ], salt + 2));
  }
  if (f.counts['job-failed'] > 0) {
    lines.push(`Something was planned in ${at('job-failed')} last night${near('job-failed')}, and by every account it went wrong. Whoever was behind it is keeping their head down.`);
  }
  if (f.counts.ram > 0) {
    lines.push(`Fender-benders across ${at('ram')} last night${near('ram')}. Insurance adjusters are having a very good morning.`);
  }
  if (f.witnesses > 0 && lines.length < 4) {
    lines.push(f.witnesses === 1 ? 'One witness came forward overnight. Police thank them for their call.' : `${f.witnesses} witnesses came forward overnight. Police thank them for their calls.`);
  }
  return lines.slice(0, 4);
}

/**
 * The fixed lines (no Incident details in them), exported so each has a pre-recorded clip
 * (`scripts/record-clips.ts`): the game is fully voiced even without live speech.
 */
export const DAWN_CLOSINGS = {
  repaid: 'And a final note: word on the water is that a certain debt on Brine Key has been settled in full. The station is quiet. The night is free.',
  failed: 'And a final note: the people Rosa owed came collecting this morning. KBRN 66.6 has gone silent. That is the news.',
  ongoing: 'That is the Dawn News. Get some sleep, Brine Key. The sun is up, and so are the police.',
} as const;

export const QUIET_NIGHT = [
  'A quiet night on the island. Police logs are thin and the gulls have the beaches to themselves.',
  'Nothing much to report. Brine Key slept, mostly. We are as surprised as you are.',
] as const;

/** A line about the Night's Weather, when there was any to speak of. */
export const WEATHER_NOTES: Readonly<Record<string, string>> = {
  'thick haze': 'Haze sat on the island all night. You could barely see the end of the pier, which suited some people.',
  'a squall off the Gulf': 'A squall came in off the Gulf overnight and left the roads shining. Whoever was out in it had their reasons.',
};

export const dawnGreeting = (night: number): string => `Good morning, Brine Key. This is the Dawn News for the morning after Night ${night}.`;

export const DEX_QUIET = 'Quiet out there tonight. Too quiet. I do not trust it.';

function closing(f: BroadcastFacts): string {
  return DAWN_CLOSINGS[f.ending ?? 'ongoing'];
}

export function fallbackDawnNews(f: BroadcastFacts): BroadcastLine[] {
  const salt = f.night * 7 + f.witnesses + f.counts['vehicle-taken'] * 3;
  const weather = f.weather ? WEATHER_NOTES[f.weather] : undefined;
  // The weather takes one of the story's four places, so the news never runs past its longest length.
  const story = storyLines(f, salt).slice(0, weather ? 3 : 4);
  const quiet = story.length === 0;
  return [
    { speaker: 'anchor', text: dawnGreeting(f.night) },
    ...(quiet
      ? [{ speaker: 'anchor' as const, text: pick(QUIET_NIGHT, salt) }]
      : story.map((text, i) => ({ speaker: i % 2 === 0 ? ('reporter' as const) : ('anchor' as const), text }))),
    ...(weather ? [{ speaker: 'reporter' as const, text: weather }] : []),
    { speaker: 'anchor', text: closing(f) },
  ];
}

/** Dex signs off and hands back to the music. */
export const SIGN_OFFS = [
  'This is Dex Marlow on The Undertow. Back to the music.',
  'KBRN 66.6, The Undertow. Keep it locked, and keep your head down.',
  'That is all from me for now. Here is something to drive to.',
] as const;

const FAILED_BECAUSE: Readonly<Record<string, string>> = {
  arrested: 'Ended in cuffs. Ouch.',
  wrecked: 'Wrecked the ride before the finish. Somebody\'s insurance is crying.',
  spotted: 'The mark spotted the tail. Rookie move, and I do not say that lightly.',
  lost: 'Lost the mark in traffic. It happens to the best of us. Mostly to the rest of us.',
  dawn: 'Ran out of night. The sun waits for no one.',
};

/**
 * Pre-written Undertow segments: Dex Marlow breaking in after something she just did. Chosen by the
 * trigger and filled from the Incident behind it, deterministically, like the Dawn News fallback.
 */
export function fallbackUndertow(f: BroadcastFacts): BroadcastLine[] {
  const place = f.latest?.where ?? null;
  /** "in the Marina", or "on the island" when the place isn't known. */
  const detail = localDetail(place, f.night + f.counts.arrest + f.counts['job-completed']);
  const inPlace = place ? `in ${place}${detail ? `, ${detail}` : ''}` : 'on the island';
  // On foot (an Incident with no vehicle), or no Incident at all.
  const car = f.latest?.vehicle ? `a ${f.latest.vehicle}` : f.latest ? 'someone on foot' : 'a car I could not make out';
  const salt = f.night * 3 + f.counts['job-completed'] + f.counts['job-failed'] * 2 + f.counts.arrest * 5 + f.counts['vehicle-taken'];
  const said = (text: string): BroadcastLine => ({ speaker: 'dex', text });
  const story = (() => {
    switch (f.trigger) {
      case 'job-completed':
        return pick([
          `Word from ${place ?? 'the island'}: somebody just pulled off a clean one${f.latest?.vehicle ? ` in a ${f.latest.vehicle}` : ''}. I know that touch. I used to share a microphone with that touch.`,
          `A job just went down ${inPlace}, smooth as a slow jam. Whoever you are out there, the airwaves salute you.`,
        ], salt);
      case 'job-failed':
        return `That ${f.latest?.jobKind ?? 'job'} ${inPlace}? Went sideways. ${FAILED_BECAUSE[f.latest?.reason ?? ''] ?? 'Better luck tomorrow.'}`;
      case 'arrest':
        return pick([
          `Blue lights ${inPlace}. Somebody is paying a fine tonight. I will play you something sad.`,
          `The police boxed in ${car} ${inPlace}. Fined and sent on their way. Embarrassing, frankly.`,
        ], salt);
      case 'chase-escaped':
        return pick([
          `The police just lost ${car} somewhere ${inPlace}. Sirens are off. Somebody out there drives like they have done this before.`,
          `Scanner says the chase ${inPlace} is over, and nobody got caught. ${car[0]!.toUpperCase()}${car.slice(1)}, vanished. I love this island.`,
        ], salt);
      default:
        return DEX_QUIET;
    }
  })();
  return [said(story), said(pick(SIGN_OFFS, salt))];
}
