import { DAWN_CLOSINGS, dawnGreeting, DEX_QUIET, QUIET_NIGHT, SIGN_OFFS } from '../broadcast/fallback';
import type { BroadcastLine } from '../broadcast/lines';
import type { UndertowTrigger } from '../broadcast/request';

/**
 * Every fixed line in the game, in the voice that says it. Each has a pre-recorded clip in
 * `public/voice/` (made by `pnpm voice:record`), so these play with no live speech at all.
 */
const rosa = (text: string): BroadcastLine => ({ speaker: 'rosa', text });

/** The story intro, before Night 1: who Rosa is, The Debt, and The Undertow. */
export const INTRO: readonly BroadcastLine[] = [
  rosa('They used to call me Static. Five years on the late show at KBRN, the only voice awake on Brine Key.'),
  rosa('When the station went under, I borrowed six thousand dollars from the wrong people to keep it on the air. It went under anyway.'),
  rosa('They want their money back in five nights. So I drive. Getaways, snatches, tails. Whatever pays.'),
  rosa('My old co-host Dex runs the frequency now, a pirate show called The Undertow. He talks about everything that happens on this island.'),
  rosa('Everything I do tonight, Brine Key will hear about. Better make it worth listening to.'),
];

/** The control primer, on the first Night. */
export const PRIMER: readonly BroadcastLine[] = [
  rosa('W to drive, S to brake and reverse, A and D to steer. Space for the handbrake.'),
  rosa('E gets me out of the car, back in, or into somebody else’s.'),
  rosa('Green beams are jobs. Stop in one and press E.'),
  rosa('Witnesses remember the car and the jacket. A respray or a change of clothes makes them wrong.'),
  rosa('M for the map. Dawn comes at six. Let’s go.'),
];

/** Rosa's own reaction at a milestone, before Dex gets to it. */
export const BARKS: Readonly<Record<UndertowTrigger, readonly BroadcastLine[]>> = {
  'job-completed': [rosa('Easy money.'), rosa('Clean. Just like old times.')],
  'job-failed': [rosa('That did not go to plan.'), rosa('Next one. Focus.')],
  arrest: [rosa('Not tonight. Not again.'), rosa('Pay the fine, Rosa. Keep moving.')],
  'chase-escaped': [rosa('Lost them.'), rosa('Still got it.')],
};

/** The fixed Broadcast lines: greetings for the five Nights, closings, quiet Nights and sign-offs. */
export const FIXED_BROADCAST_LINES: readonly BroadcastLine[] = [
  ...[1, 2, 3, 4, 5].map((night): BroadcastLine => ({ speaker: 'anchor', text: dawnGreeting(night) })),
  ...Object.values(DAWN_CLOSINGS).map((text): BroadcastLine => ({ speaker: 'anchor', text })),
  ...QUIET_NIGHT.map((text): BroadcastLine => ({ speaker: 'anchor', text })),
  ...SIGN_OFFS.map((text): BroadcastLine => ({ speaker: 'dex', text })),
  { speaker: 'dex', text: DEX_QUIET },
];

/** Everything to record. */
export const ALL_FIXED_LINES: readonly BroadcastLine[] = [...INTRO, ...PRIMER, ...Object.values(BARKS).flat(), ...FIXED_BROADCAST_LINES];
