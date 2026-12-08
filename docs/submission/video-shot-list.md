# Video shot list

A video of up to five minutes in three parts: about 90 seconds of gameplay trailer, about two and a half minutes on how it was built, and about one minute of AI credits. Total planned: 4 minutes 55 seconds.

Record at 1920×1080, 60 fps, Chromium, High quality. `?seed=` starts a fresh Night 1 with the same traffic, Jobs and Weather every time (it does not replay your driving, and nothing is saved), `?grade=0..1` to hold the light and `?weather=clear|haze|squall` to choose the Weather. Shots marked **live** must be recorded with AI on (no `?ai=off`), on the deployed site, so the Broadcast badge reads Live.

## Part 1: gameplay trailer (0:00 to 1:30)

Music: The Undertow's own tracks, recorded from the game. No voice-over; Dex and the Dawn News carry it.

| Time | Length | Shot | How to get it |
|---|---|---|---|
| 0:00 | 6 s | Dusk over Pelican Pier, the wheel turning. Title: **Static**. | `?spawn=20,500,0&grade=0.02&weather=clear`, stand still |
| 0:06 | 8 s | Rosa's intro line over the title screen, subtitled. | New game from the title screen; record the first intro line |
| 0:14 | 10 s | Driving the Motel Strip at night under the sodium lamps, drifting a corner. | `?grade=0.5&weather=clear` |
| 0:24 | 8 s | She gets out, walks to a parked muscle car and takes it. A Witness turns to look. | Play Night 1; any parked car near pedestrians |
| 0:32 | 10 s | Heat rises: cruisers behind her, lights going, down the main road. | Take a parked car in front of pedestrians and keep driving: a Witness's Report is what makes the police chase. (`?seed=7&heat=100` starts at full Heat but only brings a search: with no Report the police never recognise her.) |
| 0:42 | 8 s | Into a respray shop: the car changes colour, the police drive past. | Amber square on the map |
| 0:50 | 12 s | A Job: the green beam, the crew piling in for a Getaway, the drop-off. | Green diamond on the map |
| 1:02 | 10 s | **Live.** Dex breaks into the music about the Job she just did; his subtitle on screen with the Live badge. | Finish a Job with AI on; record the segment |
| 1:12 | 8 s | A squall: rain, wet roads, halos on the lamps, the refinery flaring across the bay. | `?weather=squall&grade=0.5`, on the Causeway bridge |
| 1:20 | 10 s | **Live.** Dawn. The Dawn News reads back the Night; cut on the anchor's last line. End card: the play link. | Let a short Night end with AI on |

## Part 2: how it was built (1:30 to 4:00)

Voice-over throughout (script the lines from the "say" column). Screen recordings of the repository, the terminal and the game.

| Time | Length | Shot | Say |
|---|---|---|---|
| 1:30 | 15 s | The glossary and the ticket list scrolling. | One person and coding agents built this in tickets. It started with a design interview that produced a glossary, decision records and a spec, before any code. |
| 1:45 | 20 s | The architecture diagram, then `src/sim` beside `src/render`. | The game is two halves. A deterministic simulation that knows nothing about the screen, and a presentation layer that only reads its snapshots. A test fails the build if the first ever imports the second. |
| 2:05 | 25 s | Terminal: `pnpm bots` running, campaigns ticking by, then the summary. | Because the simulation is deterministic, bots can play it. They run whole five-Night campaigns and check rules every tick: every Night reaches dawn, every Job ends, money never goes negative. They found two real bugs. |
| 2:30 | 35 s | **Live.** Play 40 seconds of a Night on screen at speed: take a parked car on the Motel Strip, get chased, escape. Then the Dawn News naming that car's colour and type and the Motel Strip. Side by side: the Incident log as JSON and the bulletin. (Only the Motel Strip is open on Night 1.) | This is the part I care about. Everything she does is logged as an Incident. At dawn a language model turns that log into the news. It gets facts, never free text, and every line it writes is checked: nothing invented, no number that is not in the log. If it fails, a pre-written line airs instead and the game plays the same. |
| 3:05 | 20 s | A second Night played the same way with `?ai=off`: the Pre-written badge. Then the request validator and the line checks in the code. | Here is a Night with AI off. Same game, pre-written lines. Judging never depends on a third-party service. |
| 3:25 | 20 s | A ticket file open at "Found in review", then the CI run green, then the live test run. | From early on, a second agent reviewed each ticket before it shipped, and the findings are written in the ticket. Then it was deployed, and the browser tests ran against the live site in three engines. |
| 3:45 | 15 s | Before and after: the toon-shaded build beside the grounded one; the Performance table. | Late on, the look changed from toon shading to something closer to a real Gulf Coast town at night. It still holds 60 frames a second, in a 1.9 megabyte download. |

## Part 3: AI credits (4:00 to 4:55)

Plain cards over slow night driving, with a line of voice-over each. The wording matches the README's "How AI is used" tables.

| Time | Length | Card | Say |
|---|---|---|---|
| 4:00 | 12 s | **Claude Code (Claude Opus 5.5, Claude Fable 5.2)**: design documents, all code, all tests. | Claude Code wrote the design documents, the simulation, the renderer, the music and the tests. |
| 4:12 | 10 s | **Claude Code subagents**: reviewed tickets before they shipped. | A second agent reviewed the changes. |
| 4:22 | 10 s | **Claude Haiku 5.5, through Vercel AI Gateway**: writes the Dawn News and Dex's segments, in the game. | In the game, Claude Haiku writes the radio. |
| 4:32 | 10 s | **ElevenLabs Flash v2.5, through Vercel AI Gateway**: the voices of Rosa, Dex and the news. | ElevenLabs gives it a voice. |
| 4:42 | 8 s | **Built in code, not generated**: every vehicle, person, building, Landmark, track and ambient sound. | Nothing else was generated. The cars, the people, the island and the music are all code. |
| 4:50 | 5 s | **Static**. The play link and the repository. | Play it tonight. |

## Before recording

- **Voice clips for the two weather lines** of the pre-written Dawn News are not recorded. Record the trailer's dawn with AI on, or on a clear Night.
- **The toon-shaded build** for the before-and-after shot is commit `e4fc562`; check it out into a second folder and run it locally.
- **Three shots are live.** Check the AI Gateway's remaining budget before recording them.
- **Nobody has yet played a whole Night with a squall arriving and passing**; do that first, in case it changes which shots are worth taking.
