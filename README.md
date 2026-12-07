# Static

**A crime caper on Brine Key, where the city talks back.**

Static is a stylised low-poly 3D browser game built for the [Ultimate AI Game Hackathon](https://starfieldlabs.ai/ai-hackathons/ultimate-ai-game-hackathon). You play Rosa "Static" Quintero, a former late-night radio DJ with five Nights to repay a debt. Witnesses describe your car and clothes to the police, and the pirate station The Undertow narrates what you actually did.

**▶ Play: https://static-brine-key.vercel.app** (desktop browser)

> **Status:** early build (ticket 24). Rosa drives, gets out on foot, and takes parked cars or carjacks stopped traffic on Brine Key, a Gulf Coast barrier island lit like a real town at night (a low orange sun, sodium street lamps, moonlit shadows), where traffic and pedestrians fill the streets around her. Anyone who sees a crime becomes a Witness and files a Report describing her car and clothes, sometimes wrongly. Police hunt that description: Heat rises, cruisers search and chase, and a box-in means an arrest and a fine. Respray shops and wardrobe stashes change her paint or clothes, so the Reports go stale and the trail goes cold. Green beams mark **Jobs**. In a **Getaway** she picks up a crew, shakes off the police their alarm brings, and reaches a drop-off. In a **Snatch** she steals a marked car, ideally unseen, and delivers it. In a **Tail** she follows a car to wherever it is going without being spotted. All three pay a clean-work bonus. Play runs over five 25-minute **Nights** to repay **The Debt** ($6,000). The island opens up as the Nights go on. Progress saves in the browser, and the story has two endings, followed by Free Nights. Each District has a **Landmark** you can steer by at night: Pelican Pier and its lit wheel off the Motel Strip, the shrimp docks in the Marina, the refinery flaring across the bay from the Causeway, and the stilt houses in the Backroads. Every Night has its own **Weather**, fixed by the seed: clear, thick haze, or a squall that passes through with rain and wet, shining roads. The island has its own sound under the radio: surf near the water, wind on the Causeway, the town's hum, insects in the Backroads, all muffled inside a car. During the Night the pirate station **The Undertow** plays its own music, and its host Dex Marlow breaks in after a Job, an arrest or an escape to comment on what she just did. Every dawn the **Dawn News** recaps the whole Night. Everything is voiced and subtitled: Dex, the news anchor and reporter, and Rosa, who opens the story, walks through the controls on the first Night and reacts to her big moments.

| Action | Keyboard | Gamepad |
|---|---|---|
| Accelerate / walk | W / ↑ | Right trigger |
| Brake, reverse / step back | S / ↓ | Left trigger |
| Steer / turn | A D / ← → | Left stick |
| Handbrake (drift) / sprint | Space | A or right bumper |
| Get out, get in, take a vehicle | E | Y |
| Map | M (Esc closes) | |

## Play locally

Requires Node 22+ and pnpm 9.

```bash
pnpm install
pnpm dev
```

Open the printed URL. Add `?seed=123` to the URL for a repeatable Night, or `?ai=off` to play with pre-written Broadcasts only (no calls to the Broadcast endpoint). `?broadcasts=off` and `?music=off` turn those off for one visit.

**Controls.** These are the defaults, and every one can be remapped in Settings.

| Action | Keyboard | Gamepad |
|---|---|---|
| Accelerate or walk | W or Up | RT |
| Brake or reverse | S or Down | LT |
| Steer | A and D, or Left and Right | Left stick |
| Handbrake or jump | Space | A |
| Get in or out, accept a Job | E | Y |
| Map | M | Back |
| Pause | Esc or P | Start |

**Settings** open from the title screen and the pause menu, and work from the keyboard alone. They are saved in the browser:
- **Volume:** music, Broadcasts (Dex and the Dawn News), effects, and Rosa.
- **Graphics quality:** Low, Medium or High.
- **Controls:** remap any key or gamepad button. Escape always pauses and always backs out of a menu, so it can't be reassigned.

The Night pauses when the tab is hidden.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server with hot reload |
| `pnpm build` | Type-check both configs, then build to `dist/` |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:coverage` | Unit tests with coverage of the simulation core (80% minimum) |
| `pnpm test:e2e` | Browser smoke tests (Playwright) against the production build |
| `pnpm check` | Everything above, as CI runs it |
| `pnpm handling` | Print the hatchback's acceleration, braking and drift numbers, for tuning |
| `pnpm perf` | Measure frame rate, frame work and draw calls in each District at peak Heat, and the download before the first frame, against a running `pnpm preview` (see Performance) |

## Architecture

The game is split in two (see [ADR-0005](docs/adr/0005-simulation-core-separate-from-presentation.md)):

- **Simulation core** (`src/sim`): TypeScript with a fixed 60 Hz timestep and seeded randomness. It has no DOM or three.js. Gameplay state is immutable and each tick produces a new one. Physics is [Rapier](https://rapier.rs)'s deterministic build, giving bit-identical results on every platform. Rapier's world is the one mutable object, owned by the facade and copied into immutable state after every tick. Cars use Rapier's raycast vehicle with our own arcade layer on top: engine taper to top speed, steering that softens with speed, brake-to-reverse, and a handbrake that drops rear grip for drifts. A dedicated TypeScript config with no DOM types and an architecture test enforce the boundary.
- **Presentation** (`src/render`, `src/ui`, `src/input`, `src/app`): three.js rendering, HUD and input. It reads immutable snapshots and blends between the last two ticks, so motion is smooth at any frame rate.

**Brine Key** (`src/sim/brine-key`) is a hand-written description of roads, water and the four Districts: the Marina, the Motel Strip, the Causeway and the Backroads. Seeded generation then places about 1,000 buildings, 500 trees, hiding-spot sheds and sea walls, clear of every road and stretch of water. The seed is fixed, so it is the same island every Night. Tests check that nothing sits on a road or in the water, that every water edge is walled except where a road crosses, and that each District has its intended character. The renderer draws each kind of obstacle as one instanced mesh, and the maps copy from a single pre-drawn image of the island.

There are four **vehicle types** (hatchback, muscle car, van, scooter) with different acceleration, top speed, grip and durability. All of them have their centre of mass at the floor of the chassis, for arcade stability. Damage comes from sudden changes in velocity between ticks, which is deterministic and needs no physics event queue. Damaged engines lose power, and wrecked ones stall. On foot, Rosa is a capsule moved by Rapier's character controller. Taking a civilian vehicle records a `vehicle-taken` **Incident** with its type, colour and District, ready for Witnesses and Broadcasts. Parked cars sleep in Rapier and cost nothing until something hits them.

**Living streets.** A road graph (`src/sim/road-graph.ts`) splits Brine Key's roads at every junction. **Traffic** cars are the same physics vehicles the player drives. A deterministic AI driver (`src/sim/traffic.ts`) gives them inputs. It follows the right-hand lane by pure pursuit, keeps to a speed limit per District, slows for turns, and stops at junctions, where right of way is first come, first served. It also keeps a safe gap to anything ahead. **Pedestrians** (`src/sim/pedestrians.ts`) are lightweight agents with no physics. They walk the pavements and dive back to the building line when a fast car bears down, so the game stays PG-13. Both exist only in a ring around Rosa, with density set per District. At full Motel Strip density a tick plus its snapshot costs about 0.36 ms. Language models play no part in any of this behaviour (ADR-0006).

**Witnesses and Reports** (`src/sim/witnesses.ts`). Taking a vehicle and ramming one are crimes. Each crime is recorded as an **Incident** with its District, vehicle, outfit and Witness count. Anyone within 40 m with a clear view becomes a **Witness**: a pedestrian, or a traffic driver at the wheel. A Rapier ray cast against static colliders stands in for line of sight, so buildings block it and passing cars don't. Each Witness files a **Report** of the vehicle type, colour and outfit. Every field carries a confidence that falls with distance and the dark of midnight. An unsure Witness can be *wrong*: a seeded roll may swap in another colour. Clothes are only made out on foot, or close up through a windscreen. Reports are the raw material for Heat (ticket 07) and Broadcasts (ticket 14).

**Heat and police** (`src/sim/heat.ts`, `law.ts`, `police.ts`). Heat runs 0–100 and shows as five chevrons, where the number filled is the level, so it reads without relying on colour. Witnessed crimes raise it by severity, and crimes the police see themselves raise it a lot more. While no unit can see her, it cools after 20 s. Police **only** chase on sight when she matches an active Report: vehicle type and colour while driving, clothes on foot. Units patrol like traffic. While Heat lasts, they search her last known position with sirens along shortest paths on the road graph. Any unit that can see her drives straight at her, and the rest race along the roads to her live position. Up close they take box-in positions (ahead, either side, behind). Held boxed in for 2.5 s, she is **arrested**: a fine, an `arrest` Incident, and Heat reset. Police shove; they never shoot (ADR-0004). A police ram is never counted as hers.

**Going cold** (`src/sim/services.ts`). Every District has a respray shop and a wardrobe stash, shown on both maps (amber squares and violet circles) and as glowing markers on the street. Stopped in a respray bay, she pays $150 for a new colour that no Report mentions. The shop refuses while any police unit can see her. On foot at a stash, she changes into an outfit no Report mentions. A Report is **stale** once it no longer matches what she drives, its paint or what she wears. Swapping vehicles works too. Get back into the old car and its Reports count again. Once she has changed her look so that no active Report matches her, Heat cools straight away instead of waiting 20 s. The stash, like the shop, refuses while police watch.

**Nights and The Debt** (`src/sim/save.ts`, `unlocks.ts`). Each Night lasts 25 minutes, and the sky goes from dusk to dawn. At dawn a summary shows the money earned, Jobs done and failed, peak Heat and arrests. Then she chooses what to repay toward the $6,000 Debt and can buy upgrades for her own car (a tuned engine for $1,500, a reinforced frame for $1,000). Outfits cost $40 at a stash, and resprays $150. The HUD always shows what is owed and the Nights left.

The island opens up Night by Night:

| Night | Opens |
| --- | --- |
| 1 | Motel Strip and Getaways |
| 2 | Marina and Snatches |
| 3 | Causeway and Tails |
| 4 | Backroads |

Closed Districts are hatched on the map and barricaded with roadblocks. Traffic, police and Jobs use a road network cut short at those roadblocks, and traffic U-turns at a dead end. Paying off The Debt by the dawn after Night 5 is the success ending, and Free Nights follow. Still owing it then is the failure ending, and a fresh start.

Saving is a validated v2 save in `localStorage`, written at every dawn and after every purchase. Older v1 saves are upgraded, and anything corrupt counts as no save. The title screen offers Continue, New game and a two-press Reset. Adding `?seed=` or `?spawn=` to the URL skips the title and saves nothing, for tests and filming. `window.__static.dawn()` jumps to dawn.

**Jobs** (`src/sim/jobs.ts`). Up to three offers sit at green markers around the island. Their places and pay come from the seed, through a random stream of their own, so adding Jobs never reshuffles traffic or Witnesses. Stop at a marker and press interact to accept. A **Getaway** then has three steps. First, stop at the pickup in a car with seats (not the scooter) while the crew piles in. That sets off an alarm: Heat jumps and a caller's Report describes the car. Next, shake the police. Finally, stop at the drop-off with Heat back at zero. Pay is the payout plus a 20% bonus for two or fewer Witnesses and another 20% for keeping Heat at or below the alarm's. An arrest or a wrecked crew car fails the Job; the Night goes on. New offers take 30 s to appear after a success and 60 s after a failure. Every start, crew pickup, success and failure is an Incident. The HUD shows the objective, the maps ring it, and a beam stands over it in the street.

A **Snatch** parks a marked car at a kerb when she accepts it. The drop-off stays hidden until she has the car. Taking it is an ordinary theft, so anyone who sees it files Reports and raises Heat. Each Witness also cuts the payout by 15%, down to half. The bonus has two 20% shares: one for an unseen take, one for low Heat. A wrecked marked car, an arrest or dawn fails the Job.

A **Tail** puts a car just up the street from its marker. It waits until she is within 70 m, then drives a seeded shortest route to a destination she never sees. Its driver grows suspicious fast if she is within 15 m, and slowly if she stays in clear view within 30 m. Hanging back lets the suspicion fade. A full meter means she has been spotted. Staying more than 100 m behind for 20 s means she has lost it. The car arriving at its destination is a success, with a bonus share for never letting suspicion pass half and another for low Heat.

**Dawn News** (`src/broadcast`, `api/broadcast.ts`). At every dawn the Night's Incidents become a short news bulletin, shown as subtitled lines (anchor and reporter) before the summary. A final bulletin closes each ending. The browser never talks to an AI provider. It sends the Incident log to the **Broadcast endpoint**, a Vercel Function, as enums and numbers only, so nothing a player types can reach a prompt. The endpoint validates the request and turns it into a small set of facts: counts, Districts, the car and outfit of each kind of Incident, Jobs done and failed. Then it asks Claude Haiku 5.5 through the Vercel AI Gateway for lines in a fixed JSON shape, under a fixed system prompt: the Brine Key voice, PG-13, no real people, brands or places, no weapons, and nothing that isn't in the facts. Every reply is schema-checked and content-checked: line count and length, a banned-word list, no links or handles, and no number that isn't in the facts. Anything wrong falls back to **pre-written lines** chosen by the kinds of Incident the Night had, filled in from the same facts:

- a bad reply
- a timeout (8 s)
- a Gateway error or spent credit
- a rate limit (6 a minute per player, 120 a minute per instance)
- `BROADCAST_AI=off` on the server
- no endpoint at all (local play, offline)

A badge on screen says *Live* or *Pre-written*, so the Dawn News always airs. Tests stub the model at the Gateway boundary (ADR-0002, 0003, 0006).

The spending cap is the AI Gateway's prepaid credit with auto top-up off. When the credit runs out, the Gateway refuses calls and players get pre-written news. The function authenticates to the Gateway with Vercel's OIDC token, so the repository holds no key. Any secret lives only in Vercel environment variables.

**The Undertow** (`src/broadcast/undertow.ts`, `src/audio/`, `src/app/station.ts`). During a Night the car radio plays six original tracks, composed in code (`tracks.ts`), written out note by note (`score.ts`) and played by small Web Audio synthesisers (`music.ts`). They are logged in [ASSETS.md](ASSETS.md). Music starts with her first key press, since browsers need a gesture before playing sound.

Dex Marlow, the station's host, breaks in at milestones. The Night loop drains the simulation's Incidents every frame. A milestone is:

- a Job completed
- a Job failed (except at dawn)
- an arrest
- the end of a police chase without one

At most six segments air a Night, at least 90 s apart, and a milestone that comes too soon passes. The request goes to the same Broadcast endpoint as the Dawn News, as an `undertow` kind with its trigger. A station sting and the music ducking cover the wait. If the endpoint hasn't answered in 6 s, a pre-written segment for that trigger airs instead. Every line is subtitled bottom right with a Live or Pre-written badge.

The title screen has **Broadcasts** and **Music** switches, remembered in the browser. With Broadcasts off, nothing is requested and only the music plays.

**Voices** (`src/audio/voice.ts`, `src/broadcast/speech.ts`, `api/speech.ts`). Dex, the anchor, the reporter and Rosa each have a distinct ElevenLabs voice. Each line is spoken from the first source that works:

1. **A pre-recorded clip.** Every fixed line has one: Rosa's intro, primer and reactions, and the Broadcasts' greetings, closings and sign-offs. There are 32, in `public/voice/`, recorded by `pnpm voice:record` and logged in [ASSETS.md](ASSETS.md). They load only when a line plays.
2. **Live speech.** For a line the Broadcast endpoint approved, `/api/speech` voices it through ElevenLabs on the AI Gateway.
   - **Signed lines only.** The Broadcast endpoint signs every line it returns with an HMAC key kept in the server's environment (`BROADCAST_SIGNING_KEY`), and the speech endpoint voices only signed lines, so it can't be used to speak anything else.
   - **Cached.** An identical line is served from the instance's cache with no provider call, and its response is immutable, so the CDN caches it too.
3. **The browser's own speech synthesis.** It takes over if live speech is refused (the cap, the Gateway's limit of 5 requests a minute on its free tier, no key) or offline, so the game is fully voiced with no live AI at all.

Dex is band-limited like a car radio, and the music dips under every voice. Subtitles stay up while a line is spoken, or long enough to read when it can't be.

A new game opens with Rosa's story intro, which can be skipped, and the first Night with her control primer.

Everything the game does goes through the **simulation facade**: start a Night from a seed and save, `tick(input)`, `snapshot()`, `drainIncidents()`, `endNight()`. Tests use the same facade, so a seed plus an input sequence always reproduces the same Night.

Design docs: [glossary](GLOSSARY.md) · [decision records](docs/adr/) · [spec and tickets](.scratch/static/).

**The look** (`src/render/`). It is presentation only: it reads snapshots and never changes the simulation.
- **Shading and light:** every surface is a physically based material (ADR-0007), tone mapped so bright lamps roll off instead of clipping. A colour grade keyed across the Night (`palette.ts`), taken from a Gulf Coast town, runs from an orange sunset through a near-black sky over sodium-lit streets to a peach dawn. It drives the sky dome (`sky.ts`), fog, the sun and moon and their shadows, and how brightly windows, neon, street lamps and headlights glow. Smooth surfaces (car paint, glass, water) reflect the sky. Street lamps and other cars' headlights are drawn as pools of light on the road; Rosa's own headlights are a real light. Low quality has no shadows or reflections, and a first visit without a GPU starts on Low.
- **Vehicles:** extruded side profiles in each type's proportions (`vehicle-models.ts`).
- **People:** jointed figures whose walk, run and seated poses come from a pure gait function (`character-rig.ts`).
- **Districts:** each has its own palette, window grid (drawn by a façade shader, so windows cost no geometry), prop kit and landmark (`district-kit.ts`, `hero-props.ts`).
- **Filming and screenshots:** add `?grade=0.5` to hold midnight's light, and `?weather=clear|haze|squall` to choose the Weather.

## Bot test runs

Scripted bots (`src/bots/`) play whole campaigns headlessly through the simulation facade, using the same inputs as a player. They find routes over the Night's road network, take whatever Jobs are offered and follow each objective: picking up crews, stealing marked cars, tailing, respraying when hot, bailing out of wrecks. Now and then they do something careless on purpose. Every tick is checked against invariants:

- every Night reaches dawn and ends with a valid save
- every Job that starts also ends
- Heat reaches zero once she has been out of sight long enough
- money never goes negative
- nothing leaves the island or becomes NaN
- no softlock
- the right ending follows what was repaid

A failure prints its seed, Night and tick, plus a replay command (the core is deterministic).

```bash
pnpm bots                         # 10 five-Night campaigns, 10-minute Nights
pnpm bots --campaigns 200 --first 1   # a long batch; start several with different --first to use more cores
pnpm bots --first 8 --campaigns 1     # replay one campaign
```

CI runs a short batch on every push, as Vitest tests plus a `pnpm bots --campaigns 1` stats step.

A 12-campaign batch (60 Nights, 600 game minutes, about 1,550 ticks/s per core) held every invariant. The bots started 122 Jobs: 9 completed, 90 arrests, 674 Reports filed, average Heat 10.9 of 100. They are rough players by design.

On the way, the bots found two real bugs, now fixed and covered by tests:

- A car at rest that fell asleep in the physics engine never woke for its driver, so she could be stuck in a working car.
- Police units wedged out of her sight held their posts for ever, so a chase could never end. Units that make no progress out of sight are now stood down and replaced.

## How AI is used

This table grows as the build progresses. The hackathon requires it.

| Tool / model | What it did |
|---|---|
| Claude Code (Claude Opus 5.5) | Design interview, glossary, ADRs, spec and tickets. Wrote the simulation core, renderer, tests and CI (ticket 01), the arcade vehicle model, gamepad input and chase camera (ticket 02), the Brine Key generator, island renderer and maps (ticket 03), on-foot play, vehicle types, damage and parking (ticket 04), the road graph, traffic AI and pedestrians (ticket 05), Witnesses, Reports and ramming (ticket 06), Heat, police AI and arrests (ticket 07), respray shops, wardrobe stashes and stale Reports (ticket 08), the Job framework and Getaway (ticket 09), the Snatch (ticket 10), the Tail (ticket 11), Nights, The Debt, unlocks, saves and endings (ticket 12), the bot test runs that found and fixed two game bugs (ticket 13), the Dawn News endpoint, its guardrails, fallback lines and screen (ticket 14), The Undertow: Dex Marlow's segments, their pacing and fallbacks, and six tracks composed in code (ticket 15), and the voices: the signed, cached speech endpoint, the clip recorder, the voice fallbacks, the story intro and primer (ticket 16), and the art pass: toon shading, the Night colour grade, the vehicles, the rigged and animated people, each District's façades and props and its landmark, all built in code (ticket 17; see `ASSETS.md`), and settings and accessibility: remappable controls, volumes, graphics quality, the pause menu (ticket 18), and the grounded look that replaced toon shading: physically based surfaces, shadows, tone mapping, the sky, street lamps and the Gulf Coast palette (ticket 21), the ambient sound bed, synthesised in the browser (ticket 22), Weather: seeded haze and squalls, rain, wet roads and their place in the Broadcasts (ticket 23), and the four Landmarks and the voices' local colour (ticket 24). Tuned handling against a scripted handling report |
| ElevenLabs Flash v2.5 via Vercel AI Gateway | Recorded the 32 fixed voice clips (Rosa, the anchor, Dex), and voices live Broadcast lines in the game through `/api/speech` |
| Claude Haiku 5.5 via Vercel AI Gateway (in the game) | Writes each dawn's Dawn News and Dex Marlow's in-Night segments from that Night's Incidents, through the Broadcast endpoint. It writes words only and never decides anything in the game (ADR-0006) |

## Performance

Measured on 2026-12-07 with `pnpm perf` (`scripts/perf.ts`). It opens a 1920×1080 window at pixel ratio 1 and default (Medium) quality, and starts a Night in each District at peak Heat (`?heat=100`: five stars, the police alerted at Rosa's start point). It waits 4 s for the chase to build, then samples 5 s of frames, and flags any run where the chase lapsed (Heat fell or Rosa was arrested); none did.
- **"Work":** the CPU time each frame spends in the game's own code (simulation, scene, HUD). It does not include GPU time.
- **Frame rate:** capped by the display's 60 Hz refresh, so the work time shows the headroom below that cap.
- **GPU check:** each browser's WebGL renderer was checked to be the GPU: ANGLE on Metal in Chromium, "Apple GPU" in WebKit, and "Apple M1, or similar" in Firefox (Firefox blurs the name for privacy).

**Reference machine:** MacBook Pro, Apple M1 Max, integrated 32-core GPU, macOS 27.2.

| District | Chromium 159 (GPU) | WebKit 27.2 (Safari's engine) | Firefox 159 | Draw calls | Triangles |
|---|---|---|---|---|---|
| Marina | 60 fps · work 1.3 / 1.5 ms | 60 fps · 1.7 / 2.0 ms | 120 fps · 2.0 / 3.0 ms | 141 | 174k |
| Motel Strip | 60 fps · 2.0 / 2.2 ms | 60 fps · 2.3 / 3.0 ms | 120 fps · 2.7 / 4.0 ms | 253 | 225k |
| Causeway | 60 fps · 1.5 / 1.7 ms | 60 fps · 1.9 / 2.0 ms | 120 fps · 2.1 / 3.0 ms | 127 | 168k |
| Backroads | 60 fps · 1.5 / 1.7 ms | 60 fps · 1.9 / 2.0 ms | 120 fps · 2.0 / 3.0 ms | 130 | 171k |

Police within range of Rosa while sampling: 2 in the Marina, 6 in the Motel Strip, and 4 each in the Causeway and Backroads. Vehicles within draw distance: 15, 36, 18 and 18.

Work times are the mean and the 95th percentile per frame, out of a 16.7 ms budget. At the 95th percentile, frames arrive in 16.8 ms in Chromium and 18.0 ms in WebKit; Firefox ran uncapped at 120 fps in this run (9.2 ms).

Draw calls and triangles roughly doubled with ticket 21: the sun and moon's shadows draw the buildings, cars and people a second time. Before it the four Districts took 98, 165, 67 and 71 draw calls. On Low quality (no shadows or reflections) the Motel Strip at peak Heat costs 1.52 ms of CPU work per frame against 1.45 ms before the ticket, with 97 draw calls against 87.

- **Stress test:** the Motel Strip at High quality and pixel ratio 2 (3840×2160 pixels, four times the pixels of 1080p) still holds 60 fps in Chromium. Frames take 16.8 ms at the 95th percentile, with 285 draw calls.
- **Download:** 1.88 MB is transferred before the first frame (three files, compressed). No audio is fetched before play. Music is synthesised in the browser, and each voice clip streams the first time its line is spoken (2.2 MB in total, on demand).
- **Draw calls in this pass:** in the Motel Strip they fell from 288 to 165. Roads are now one mesh per surface and water one mesh. Each car's head and tail lights are one unlit mesh. People beyond 40 m are a single baked mesh instead of a 9-part rig.
- **Caveat:** the M1 Max's GPU is integrated, but much stronger than most laptops' integrated graphics. The stress test's headroom suggests 1080p at Medium holds on weaker GPUs, and the Low preset roughly halves the pixels again. Neither has been measured on such a machine.

**Browsers:** the full browser suite (21 tests) passes in Chromium, WebKit and Firefox, run locally with `E2E_BROWSERS=chromium,webkit,firefox pnpm test:e2e`. CI runs Chromium.

## Licence

Code: MIT. Assets made with tools are listed with their tool, plan, date, licence and method in [ASSETS.md](ASSETS.md).
