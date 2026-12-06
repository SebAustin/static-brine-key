# Asset ledger

Every asset the game ships that was made with a tool, with its tool, plan, date, licence and prompt
or method. Code is MIT (see the README). Later tickets add art (17) and voices (16).

## Music: The Undertow

Six original tracks, composed as data in [`src/audio/tracks.ts`](src/audio/tracks.ts) and
synthesised in the browser by [`src/audio/music.ts`](src/audio/music.ts) (Web Audio). No samples,
recordings or model-generated audio are used, so there are no third-party rights to clear.

The spec planned about six tracks from a music model. On 2026-12-06 we chose to compose them in
code instead. The only music model on hand (ElevenLabs Music v2.5 through Higgsfield) would have
cost about 105 credits for six tracks, against a balance of 0.31. Model-made tracks can replace
these later through the same track list.

| Track | File | Tool | Plan | Date | Licence | Method |
|---|---|---|---|---|---|---|
| Salt Line | `src/audio/tracks.ts` (`salt-line`) | Claude Code (Claude Opus 5.5) | Claude subscription | 2026-12-06 | MIT | 84 bpm lo-fi in A minor, Am7–Fmaj7–Dm7–E7, swung hats, triangle lead over minor pentatonic |
| Motel Neon | `src/audio/tracks.ts` (`motel-neon`) | Claude Code (Claude Opus 5.5) | Claude subscription | 2026-12-06 | MIT | 104 bpm synthwave in E minor, Em–C–G–D, four-on-the-floor, octave bass, sawtooth lead |
| Causeway Drift | `src/audio/tracks.ts` (`causeway-drift`) | Claude Code (Claude Opus 5.5) | Claude subscription | 2026-12-06 | MIT | 76 bpm dub in D minor, Dm–Dm–Gm–A7, offbeat chord stabs, one-drop kick, dorian sine lead |
| Low Tide | `src/audio/tracks.ts` (`low-tide`) | Claude Code (Claude Opus 5.5) | Claude subscription | 2026-12-06 | MIT | 120 bpm bossa-style in F, Fmaj7–Gm7–Am7–B♭maj7, offbeat stabs, major pentatonic lead |
| Backroads Static | `src/audio/tracks.ts` (`backroads-static`) | Claude Code (Claude Opus 5.5) | Claude subscription | 2026-12-06 | MIT | 96 bpm crime funk in G minor, Gm7–Gm7–Cm7–D7, busy sixteenth bass, square lead |
| Sixty-Six Point Six | `src/audio/tracks.ts` (`sixty-six-point-six`) | Claude Code (Claude Opus 5.5) | Claude subscription | 2026-12-06 | MIT | 70 bpm late-night ambient in C minor, Cm9–A♭maj7–E♭maj7–B♭, sparse drums, slow dorian sine lead |

Each track is a 32-bar loop played twice: an intro, a groove, the full band, then a breakdown. Its
lead melody is written out from the track's seed by [`src/audio/score.ts`](src/audio/score.ts),
so it is the same every time it plays.

The station sting (tuning static and a two-note chime) is synthesised in `music.ts` with the same
licence.
