# Spec: Static (the city talks back)

**Status:** ready-for-agent

Vocabulary follows `GLOSSARY.md`. Decisions follow `docs/adr/0001`–`0006`.

## Problem Statement

The Ultimate AI Game Hackathon asks for an original, playable game, "inspired by GTA VI" in vibe and ambition only, built with AI across engineering, systems and content. Judges score four things: **gameplay**, **use of AI** (in the pipeline and in the game), **technical execution**, and **architecture and code**. A judge must be able to play for free; an unplayable game, or one that copies another game's characters, art, maps or music, is disqualified. The builder is one person working with coding agents, with roughly eight weeks (submissions close 31 Jan 2027, 23:59 GMT+1).

Most AI game entries either use AI only in the pipeline (invisible to players) or put a chatbot in the game that is slow, costly and breaks when the API is down. Open-world crime games make the city feel indifferent: it doesn't remember what *you* did tonight.

## Solution

**Static** is a stylised low-poly 3D crime caper on **Brine Key**, a fictional subtropical island, played in the browser. The player is **Rosa "Static" Quintero**, a former late-night radio DJ with five **Nights** to repay **The Debt**. Each Night she takes **Jobs** (**Getaway**, **Snatch**, **Tail**) across four **Districts**. **Witnesses** who see her file **Reports** describing her vehicle, paint and clothes; police hunt that description, so a respray, a vehicle swap or a change of clothes makes Reports stale and cools **Heat**. There are no firearms; police end a chase by boxing her in.

The signature is that **the city talks back**: during the Night, **Dex Marlow** on the pirate station **The Undertow** narrates her actual **Incidents** live, and every Night ends with the **Dawn News** recapping them. A language model writes only the words, from a structured Incident log, through our own capped server; if AI is unavailable or the cap is hit, pre-written lines take over and the game plays identically. After The Debt is repaid, **Free Nights** continue without a deadline.

## User Stories

### Starting and playing

1. As a judge, I want to open a single web link and be playing within seconds, so that I can evaluate the game without installing or paying for anything.
2. As a judge, I want the first-play download to be small, so that the game loads quickly even on modest connections.
3. As a player, I want a title screen with Continue and New Game, so that I can resume or restart.
4. As a player, I want a short in-world introduction to Rosa, The Debt and The Undertow, so that I understand why I'm doing Jobs.
5. As a player, I want a brief, skippable control primer on my first Night, so that I learn driving, getting in and out of vehicles, and Jobs without reading a manual.
6. As a player, I want progress saved automatically in my browser, so that I can stop and come back later without an account.
7. As a player, I want to reset my save from the menu, so that I can start the story again.

### Driving and moving

8. As a player, I want arcade car handling that feels responsive and forgiving, so that chases are fun rather than a fight with physics.
9. As a player, I want handbrake turns and drifting, so that I can take tight corners in a chase.
10. As a player, I want a few vehicle types with clearly different handling (e.g. hatchback, muscle car, van, scooter), so that choosing a vehicle is a real decision.
11. As a player, I want to get out of a vehicle and move on foot, so that I can swap vehicles, change clothes and approach Snatch targets quietly.
12. As a player, I want to take a parked or stopped civilian vehicle, so that I can lose a Report that describes my current vehicle.
13. As a player, I want vehicles to take visible damage and eventually stall, so that reckless driving has consequences.
14. As a player, I want a chase camera that keeps the road ahead readable at speed, so that I can see where I'm going.
15. As a player using a gamepad, I want full gamepad support, so that driving feels natural.
16. As a player, I want to remap keys, so that the controls suit my keyboard and hands.

### Brine Key

17. As a player, I want Brine Key to have four distinct Districts (the Marina, the Motel Strip, the Causeway and the Backroads), so that each area looks and plays differently.
18. As a player, I want the Causeway to support long high-speed chases, the Backroads to offer hiding spots and dirt shortcuts, the Motel Strip to be dense and neon, and the Marina to have tight lanes and water, so that chase tactics change by District.
19. As a player, I want ambient traffic and pedestrians, so that the island feels alive and Witnesses come from a believable population.
20. As a player, I want a minimap and a full map with Job markers, so that I can navigate.
21. As a player, I want the island's look to shift from dusk through night to dawn over a Night, so that time passing is felt.
22. As a player, I want Districts to unlock progressively over the first Nights, so that the island opens up as the story advances.

### Jobs

23. As a player, I want to pick up Jobs from markers or calls, so that I choose what to do each Night.
24. As a player, I want a **Getaway** Job where I collect a crew and must shake off the police, so that I get a high-speed chase.
25. As a player, I want a **Snatch** Job where I take a marked item or vehicle unseen and deliver it to a drop-off, so that I get a stealth challenge.
26. As a player, I want a **Tail** Job where I follow a target vehicle without being spotted, so that I get a restraint challenge.
27. As a player, I want clear success and failure conditions and on-screen feedback for every Job, so that I know where I stand.
28. As a player, I want Jobs to pay money toward The Debt, with bonuses for clean work (few Witnesses, low Heat), so that playing smart is rewarded.
29. As a player, I want a failed Job to cost me time or Heat but not end the Night, so that mistakes create stories rather than restarts.
30. As a player, I want Jobs to vary in location and details from Night to Night, so that replaying stays fresh.

### Witnesses, Reports and Heat

31. As a player, I want pedestrians and drivers who see a crime to become Witnesses, so that being seen matters.
32. As a player, I want to see when I've been witnessed, so that I can react.
33. As a player, I want a Witness's Report to describe my vehicle type, its colour, my clothes and where it happened, so that police hunt a specific description, not just me.
34. As a player, I want Reports to be imperfect (a Witness may get the colour wrong or only see the vehicle), so that the system feels human.
35. As a player, I want police to search for vehicles and people matching active Reports, so that matching the description is what puts me at risk.
36. As a player, I want a respray, a vehicle swap or a change of clothes to make matching Reports stale, so that I can outsmart the police instead of only outrunning them.
37. As a player, I want Heat to rise with fresh Reports and serious Incidents and fall when I break line of sight and the Reports go stale, so that escaping is a skill.
38. As a player, I want the Heat display to use shape and colour, not colour alone, so that colour-blind players can read it.
39. As a player, I want police to try to box me in and stop me, with no shooting, so that chases feel tense but stay a caper.
40. As a player, I want getting caught to cost money and end the current Job, not the save, so that the stakes are real but fair.
41. As a player, I want respray shops and wardrobe stashes on the map, so that I know where to go to cool off.

### The city talks back

42. As a player, I want The Undertow to play during the Night with original music, so that driving has a soundtrack and an identity.
43. As a player, I want Dex Marlow to comment on things I actually did this Night (the District, the vehicle colour, how many Witnesses), so that the city feels like it's watching me.
44. As a player, I want Dex's segments to come at natural moments (after a Job, after a chase), not constantly, so that the commentary stays special.
45. As a player, I want every Night to end with a Dawn News Broadcast recapping that Night's Incidents, so that each session ends on a payoff.
46. As a player, I want subtitles for every voiced line, so that I can follow without sound.
47. As a player, I want a "Broadcasts off" option, so that I can play with music only.
48. As a judge, I want the game to play identically when the AI service is down or the spending cap is hit, with pre-written lines covering the gaps, so that judging never depends on a third-party API.
49. As a player, I want Broadcasts to stay PG-13 and never mention real people or brands, so that the game is safe to stream and show.
50. As a player, I want Rosa to react briefly to big moments in her own voice, so that the Protagonist has a personality.

### Story and progression

51. As a player, I want five Nights to repay The Debt, with the amount owed and Nights remaining always visible, so that I feel the deadline.
52. As a player, I want each Night to introduce a new Job or District, so that the five Nights escalate.
53. As a player, I want an ending when I repay The Debt, with a special final Dawn News, so that the story concludes.
54. As a player, I want a clear failure ending if I don't repay The Debt in time, with the option to retry from the start, so that the deadline means something.
55. As a player, I want Free Nights after the ending, so that I can keep playing for fun.
56. As a player, I want to spend money on resprays, outfits and vehicle upgrades, so that money has uses beyond The Debt.
57. As a player, I want a Night summary screen after the Dawn News (money earned, Jobs done, peak Heat), so that I can see how I did.

### Settings, performance and accessibility

58. As a player on an ordinary laptop, I want a steady 60 fps at 1080p, so that the controls stay responsive.
59. As a player, I want a graphics quality setting, so that I can trade looks for speed on weak hardware.
60. As a player, I want separate volume controls for music, Broadcasts, effects and Rosa, so that I can balance the audio.
61. As a player, I want the game to pause when I switch tabs, so that I don't crash while away.
62. As a player, I want to play in Chrome, Firefox or Safari on desktop, so that my browser choice doesn't matter.

### Judges and the submission

63. As a judge, I want the README to explain how to run the game and to list every AI tool and model used and what each one did, so that I can score use of AI.
64. As a judge, I want an asset ledger recording the tool, plan, date and prompt for every generated asset, so that I can verify rights and provenance.
65. As a judge, I want the code organised around a clear simulation core and presentation layer, with documented decisions, so that I can score architecture and code.
66. As a judge, I want visible evidence of testing (unit tests, bot test runs over seeded Nights, browser smoke tests) in the repo and CI, so that I trust the game's stability.
67. As a judge, I want a video of up to five minutes showing gameplay and how the game was built, so that I can see its best moments quickly.
68. As the builder, I want no API keys or credentials in the repository, so that the public repo is safe.
69. As the builder, I want a hard monthly spending cap on live AI, so that a viral moment can't run up a bill.
70. As the builder, I want usage logs for live AI calls, so that I can see what the game generated and what it cost.

## Implementation Decisions

### Architecture (ADR-0005)

- **Simulation core**: pure TypeScript, no rendering or DOM dependencies, fixed timestep (60 Hz), all randomness from a seeded generator. It owns vehicles, the Protagonist on foot, traffic, pedestrians, Witnesses and Reports, Heat and police, Jobs, the Night clock, money and The Debt.
- **Simulation facade**: the single public interface of the core and the main test seam. Its shape:
  - start a Night from a seed plus a save (progress, unlocks, money, Night number);
  - advance one fixed tick given the player input for that tick (a device-agnostic action set: throttle, brake, steer, handbrake, interact, and so on);
  - read a snapshot of the world (entities and their transforms, Heat, active Reports, Job state, Night clock);
  - drain the Incidents produced since the last read;
  - end the Night and get the updated save.
- **Presentation layer**: three.js rendering, audio, UI, input mapping (keyboard, mouse, gamepad, remapping) and the camera. It reads snapshots and Incidents and never mutates simulation state directly. Rendering interpolates between ticks for smooth motion.
- **Physics**: Rapier (WASM) for collisions and the static world; our own arcade raycast vehicle model on top. Physics runs inside the simulation core on the fixed tick.
- **World generation**: Brine Key's road network and building placement are generated in code from a fixed layout description and a small kit of modules, so layout changes are cheap and deterministic. The island is about 1.6 × 1.0 km: about 35 s flat out along the Strip, about 1 min through the grid. It is kept compact on purpose, so a solo build can fill it densely and chases loop through familiar landmarks.

### Gameplay rules

- **Incident**: a typed record of something the Protagonist did (Job started, completed or failed; vehicle taken; collision with police; Witness created; escape; arrest), with District, vehicle type and colour, outfit and Witness count. Incidents are the only input to Broadcasts.
- **Witness and Report**: Witnesses are spawned from nearby pedestrians and drivers with line of sight to a crime. A Report records the observed vehicle type, colour, outfit and place, each with a confidence that can be wrong. Reports go stale when the Protagonist's current vehicle, paint or outfit no longer matches.
- **Heat**: derived from fresh Reports and Incident severity; decays over time out of police sight; drives police count and aggression. Police behaviour is deterministic game AI, state machines plus steering (ADR-0006).
- **Arrest**: police box the Protagonist in until she is stopped for a set time. Arrest costs money and fails the current Job; the Night continues.
- **Nights**: about 20–30 real minutes, dusk to dawn. The Debt must be repaid by the end of Night 5. Each of the first Nights unlocks a District or Job type. Free Nights follow the ending.
- **No firearms** (ADR-0004).

### The city talks back (ADR-0002, ADR-0003, ADR-0006)

- **Broadcast endpoint**: a server function on Vercel and the second test seam. Input: the Night's Incident log (structured, compact) plus the Broadcast kind (Undertow segment or Dawn News). Output: checked JSON, an ordered list of lines with speaker and text, plus a flag saying whether the lines are live or fallback.
- **Model access**: through the Vercel AI Gateway with a hard spending cap; a fast, low-cost model (Claude Haiku 5.5) generates the text. No provider is ever called from the client.
- **Guardrails**: a fixed system prompt (Brine Key voice, PG-13, no real people or brands, no slurs, refer only to the given Incidents); schema validation of the output; a content check. Any failure, timeout or cap hit returns pre-written fallback lines selected by Incident type.
- **Voice**: hosted text-to-speech through the same capped server, cached per line. Pre-recorded fallback clips cover the fixed lines. Every line is subtitled.
- **Pacing**: Undertow segments trigger on Incident milestones (Job end, chase end), rate-limited per Night; Dawn News triggers at the end of the Night. Generation starts early enough that a segment is ready when it is needed; if it isn't, the fallback plays.

### Platform

- Desktop Chrome, Firefox and Safari; keyboard and mouse plus gamepad; no mobile or touch.
- Saves in the browser's local storage only.
- Target: 60 fps on integrated graphics at 1080p; under 25 MB before first play, with music and voice streamed later; a graphics quality setting.
- Deployed to Vercel; all secrets in Vercel environment variables.

### Content pipeline

- Roads and buildings: procedural from a kit of generated textures and façades.
- Hero props and 3–4 vehicles: text-to-3D (e.g. Meshy), cleaned up and reduced.
- Characters: low-poly models rigged and animated with Mixamo.
- Music: about six original Undertow tracks from a music model whose licence allows shipping.
- Every generated asset is logged in an asset ledger (tool, plan, date, prompt).
- No characters, art, maps or music from GTA or any other game.

## Testing Decisions

- **Good tests check behaviour through a seam, not internals.** A test sets up a Night (seed plus save), feeds inputs and asserts on snapshots and Incidents, or calls the Broadcast endpoint and asserts on its output. Tests never reach into private system state, so internals can be refactored freely.
- **Seam 1, the simulation facade** (Vitest, 80%+ coverage of the core). Examples: driving into a Witness's line of sight during a Snatch produces a Report with the right vehicle colour; a respray makes that Report stale and Heat then decays; completing a Getaway pays money toward The Debt; failing to repay by Night 5 produces the failure ending; the same seed and inputs always produce identical snapshots (determinism).
- **Bot test runs**: scripted bots play thousands of seeded Nights headlessly through the same facade and check invariants: no softlocks, every Job reaches success or failure, Heat always returns to zero when out of sight long enough, money never goes negative unexpectedly, and a Night always ends.
- **Seam 2, the Broadcast endpoint** (Vitest with the model call stubbed at the Gateway boundary): valid Incidents produce schema-valid lines; malformed model output, timeouts and a cap hit each return fallback lines with the fallback flag set; content that fails the check is rejected.
- **Browser smoke tests** (Playwright): the deployed build loads, starts a Night, accepts driving input, shows the HUD, plays a fallback Broadcast with AI disabled, and screenshots key states at desktop sizes. Rendering is not unit-tested.
- **Continuous integration**: unit tests, a short bot run and smoke tests on every push.
- **Prior art**: none yet; this spec establishes the patterns.

## Out of Scope

- Firearms and any shooting (ADR-0004).
- Mobile, touch and console builds.
- Multiplayer, accounts, cloud saves and leaderboards.
- Language-model-driven behaviour for police, traffic or Witnesses (ADR-0006).
- Live 3D or world generation at runtime; all assets are generated offline and shipped as files.
- Open-ended chat with characters.
- Localisation beyond English.
- More than four Districts or more than three Job types before code freeze.
- Any content from GTA or other games.

## Further Notes

- **Schedule**: code freeze 24 Jan 2027; 24–31 Jan for the video, README, deck and submission. Milestones: wk 1–2 car handling and grey-box Brine Key; wk 3 Witnesses, Reports, Heat and police; wk 4 Jobs, Nights and The Debt; wk 5 live Broadcasts with fallbacks; wk 6 art and audio pass; wk 7 polish, performance and bot test runs.
- **Scoring weights** are announced at kick-off; revisit priorities then.
- **Submission**: playable link, public GitHub repo (MIT for code, assets under their tools' licences), README with the AI tools list, video of up to 5 minutes (about 90 s trailer, about 2.5 min "how we built it", about 1 min AI credits), PDF deck.
- Watch for tool shutdowns during the build window; download generated assets early.
