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

## Voice clips

The 32 fixed lines in [`src/voice/script.ts`](src/voice/script.ts), recorded by `pnpm voice:record` ([`scripts/record-clips.ts`](scripts/record-clips.ts)) into `public/voice/<key>.mp3`. The key is a hash of the speaker and the text, and [`public/voice/manifest.json`](public/voice/manifest.json) lists each clip's speaker and exact text. The prompt for each clip is its line of text, exactly as listed there.

- **Lines:**
  - Rosa: the 5-line story intro, the 5-line control primer and 8 reactions.
  - The anchor: Dawn News greetings for Nights 1–5, the 3 closings and the 2 quiet-Night lines.
  - Dex: his 3 sign-offs and his quiet line.
- **Tool:** Vercel AI Gateway, model `elevenlabs/eleven-flash-v2.5`.
- **Voices:** ElevenLabs preset voices: Brian (Dex), Matilda (the anchor), Liam (the reporter) and Laura (Rosa).
- **Plan:** the Vercel AI Gateway free tier, on the project's team.
- **Date:** 2026-12-06.
- **Licence:** ElevenLabs output, under ElevenLabs' and Vercel AI Gateway's terms of service.

Two clips were transcribed back (`elevenlabs/scribe-v2`) to check they say their lines.

The same voices speak live Broadcast lines through `/api/speech` (see the README). Those are generated on demand and cached, not shipped.
