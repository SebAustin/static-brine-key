# 15: The Undertow live

**What to build:** During the Night, The Undertow plays original music, and Dex Marlow breaks in at natural moments (after a Job, after a chase) to comment on what the Protagonist just did, using the same Broadcast endpoint and fallbacks.

**Blocked by:** 14 Dawn News, end to end

**Status:** done (music composed in code rather than by a music model; see Comments)

- [x] Segments trigger on Incident milestones and are rate-limited per Night
- [x] Generation starts early enough that a segment is usually ready when needed; if not, a fallback plays
- [x] About six original music tracks stream in after first play, and their licences are logged in the asset ledger
- [x] A Broadcasts off toggle leaves music only
- [x] All segments are subtitled
- [x] Tests: milestone Incidents trigger a segment request; the rate limit is respected; Broadcasts off suppresses requests

## Comments

- 2026-12-06: Built.
  - `src/broadcast/undertow.ts`: `milestone` detects a Job completed, a Job failed (except at dawn), an arrest, or a chase ended without one. That last one is Heat back at 0 after the police pursued her. `pace` allows 6 segments a Night, 90 s apart. `createUndertow` keeps the Night's log, requests a segment at the milestone, lets a milestone pass while Dex is on air, and airs the pre-written segment if nothing arrives in 6 s, dropping a late answer.
  - The Broadcast endpoint gained an `undertow` kind with a trigger, validated so only it has one. It has Dex's own fixed system prompt, 1–3 lines spoken by `dex` only, the same content check, and pre-written segments per trigger that use the triggering Incident's place and car.
  - `src/app/station.ts` wires the radio, Dex and the subtitles into the Night loop. The loop now drains Incidents every frame, and the Dawn News gets the station's log plus whatever the Night still holds.
- Music: six original tracks composed as data (`src/audio/tracks.ts`), written out by `src/audio/score.ts` (pure and tested) and synthesised by `src/audio/music.ts` (Web Audio, with a look-ahead scheduler). Each track is a 32-bar loop (intro, groove, full, breakdown), played twice. The music starts on her first key press, ducks under Dex, and plays a station sting before each break-in. It is logged in `ASSETS.md`, created here.
  - **Departure from the spec:** the spec planned tracks from a music model. The one available (ElevenLabs Music v2.5 through Higgsfield) cost about 105 credits for six, against a balance of 0.31. The user chose code-composed tracks, which are MIT and add a few kilobytes. "Stream in after first play" holds in that nothing plays until her first input.
- Settings: Broadcasts and Music switches on the title screen, stored in `localStorage` (`static.settings`). `?broadcasts=off` and `?music=off` override them for one visit. Broadcasts off means no segments and no requests. The Dawn News still airs at dawn, as the Night's recap screen.
- Tests:
  - Milestones, pacing across a whole Night, requests at a milestone, rate limiting, and Broadcasts off sending nothing.
  - The deadline fallback with a late answer dropped, and no overlap while Dex is on air.
  - On the endpoint: trigger validation, Dex's prompt and speaker rule, and fallbacks per trigger, including with no Incident.
  - The score: well-formed, in range, the arrangement, deterministic, the tracks distinct.
  - Settings.
  - E2E: a cued segment is subtitled; Broadcasts off airs and requests nothing; the title switches persist. The browser tests use a `__static.cue(trigger)` hook, which is paced and silenced like a real milestone.
- Review fixes:
  - **Blocker:** the client accepted only Dawn News speakers, so every live Dex segment would have been dropped as offline after the model call was paid for. Replies are now checked against the requested kind's speakers and line count, with a test using a `dex` reply.
  - The music scheduler skips bars missed during a stall instead of playing them all at once.
  - Subtitles and track names go to a live region that is always in the page, so screen readers announce them.
  - The 6 s deadline also ends the request.
  - No segment is requested on the dawn frame.
  - Fallbacks about her on foot don't describe a car.
  - The title switches show and store the saved choice, not a URL override.
- Known gaps:
  - Escapes are announced once Heat is back to 0, which can be 20–45 s after the police lose her.
  - Music starts on a key press or click, so a gamepad-only player hears nothing until then.
  - The live model still needs AI Gateway credit (ticket 14), so segments are pre-written for now.
  - Volume sliders come with ticket 18.
  - Dex is subtitled only until voices arrive (ticket 16).
