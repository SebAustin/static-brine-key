# Asset ledger

Every asset the game ships that was made with a tool, with its tool, plan, date, licence and prompt
or method. Code is MIT (see the README).

No character, vehicle, building, map, music or text is taken from GTA or any other game. Every model
below was designed for Brine Key and is built in the browser from the code listed.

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

The ambient sound bed (surf, wind, traffic hum, insects, gulls, a ship's horn) is likewise synthesised in the browser by [`src/audio/ambience.ts`](src/audio/ambience.ts) from filtered noise and oscillators (Claude Code with Claude Fable 5.2, ticket 22, 2026-12-07, MIT). No samples, recordings or model-generated audio are used.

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

## Art: Brine Key's look

Every model, kit and effect is built in code at load time by the files listed. Nothing is
imported, sampled or traced from another source, so there are no third-party rights to clear.

The spec planned text-to-3D models (e.g. Meshy) for the vehicles and hero props, and Mixamo
rigging and animation for the characters. On 2026-12-06 we chose to build them in code instead:
- **Cost:** through Higgsfield, Meshy costs 25 credits a model, so the set would have come to
  about 250 to 350 credits, against a balance of 0.31.
- **Sign-in:** Mixamo needs the owner's Adobe sign-in, which an agent can't use.

Generated models can replace these later: each type's model is created in one place.

All rows: **Tool:** Claude Code (Claude Opus 5.5). **Plan:** Claude subscription. **Date:**
2026-12-06. **Licence:** MIT. The exceptions are the two rows marked ticket 21 and ticket 24
(Surfaces and light, Landmarks): Claude Code (Claude Fable 5.2), 2026-12-07.

| Asset | Files | Method |
|---|---|---|
| Landmarks | `src/render/landmarks.ts` | Pelican Pier and its turning wheel, the shrimp docks and Tidewater Ice house, the refinery and its flares, the stilt houses and Muddy's Bait: all built in code, with invented names on every sign (ticket 24) |
| Surfaces and light | `src/render/surface.ts`, `src/render/sky.ts`, `src/render/street-lights.ts` | Physically based materials on every lit surface; a shader sky dome with sun, moon and stars that smooth surfaces reflect; sodium street lamps with drawn pools of light (ticket 21) |
| Wear, pavements and the finished frame | `src/render/grain.ts`, `src/render/post.ts`, `src/render/island-view.ts` | Asphalt speckle, resurfaced patches and cracks; concrete paving with joints beside every asphalt road; mottled ground: all shader noise from each point's place in the world, with no texture files. On Medium and High each frame is finished with bloom on lamps, neon and lit windows and a film grade (a touch less colour, darker corners, grain); High adds ambient occlusion at half resolution. `docs/trials/realism-before-after.jpg` shows the difference |
| Night colour grade | `src/render/palette.ts`, `src/render/scene.ts` | Six keyframes (sunset pink, dusk violet, night teal ×2, pre-dawn, dawn peach) eased between. They drive the sky, fog distance, hemisphere and sun light, and the glow of windows, neon and lamps. `?grade=0..1` holds it for filming |
| Code-built car bodies (shown with `?models=code`, and if a model fails to load) | `src/render/vehicle-models.ts` | A side profile per type in units of its physics box, extruded to its width, with a narrower glass cabin and a painted roof. Merged trim: bumpers, grille, sills; stripes, scoop and spoiler on the muscle car; door seams and roof rack on the van; livery and push bar on the cruiser. Glowing head and tail lights. Every car of a type shares one geometry |
| Faceted hatchback, muscle car, van and police cruiser bodies (fallback) | `public/models/{hatchback,muscle,van,cruiser}.glb`, `docs/trials/*-reference-sheet.png`, `src/render/generated-models.ts` | Higgsfield on the Plus plan, 2026-12-12, 7 credits each (28 in all). For each: a four-view reference sheet from GPT Image (1 credit), in the words "a generic unbranded ... stylised low-poly with large flat faceted planes", for a late-1990s five-door hatchback, a 1970s two-door fastback muscle coupe, a 1990s boxy panel van and a 1990s four-door saloon; then Tripo H3.1 multiview-to-3D on the cropped views (6 credits), giving an untextured shell of about 3,700 triangles and 125 to 135 KB. The game cuts each shell's modelled wheels away, opens its arches round the physics wheels, and draws it in flat facets in the car's own paint, with its window panels as glass, a code-built dark interior and the game's lamps. The cruiser's black-and-white livery (white doors and roof) and light bar are the game's own. Since 2026-12-16 these stand in only when a realistic body (the next row) will not load, and with `?models=faceted`; `?models=code` shows the code-built bodies instead (the scooter is always code-built). `scripts/measure-model.ts` measures a new file, `scripts/view-models.ts` draws every fitted body (`docs/trials/fitted-cars.jpg`) and `scripts/compare-models.ts` photographs Rosa's car both ways (`docs/trials/hatchback-side-by-side.jpg`). An earlier text-to-3D hatchback (Tripo, 2026-12-11, 2.5 credits) came out smooth and realistic, did not suit the island, and is not shipped |
| Realistic hatchback, muscle car, van and police cruiser bodies | `public/models/{hatchback,muscle,van,cruiser}-real.glb`, `docs/trials/*-real-reference-sheet.png`, `src/render/textured-body.ts`, `src/render/paint-tint.ts` | Higgsfield on the Ultra plan, 2026-12-16, about 14 credits each. For each: a four-view reference sheet from the default image model at 2K (1.75 credits), in the words "Orthographic model turnaround sheet of ONE realistic car ... a generic unbranded" late-1990s five-door hatchback, early-1970s two-door fastback muscle coupe, 1990s boxy panel van with glass in the cab only, or 1990s four-door saloon, "realistic production-car detail like a photographed real vehicle ... Body paint: plain solid gloss white on every painted panel ... Trim: matte black plastic, no chrome ... no logos, no badges, no licence plates, no text"; each car cut out of its sheet into a square view, then Tripo H3.1 multiview-to-3D with detailed PBR textures (12 credits), about 11,000 triangles; `scripts/shrink-model.ts --size 1024 --drop-orm` brings each to 1024-pixel colour and normal maps (the roughness map is dropped: the game sets its own finish) and about 0.56 MB; 2048-pixel textures looked no better at the game's distance and overwhelmed a GPU-less WebKit runner. The game drops each model's own wheels and whatever covers its own (`textured-body.ts`), and draws the body with its own texture except where it is white paint, which takes the car's colour, resprays and damage (`paint-tint.ts`); the window band is told apart by shape, so its light glass keeps its texture. The cruiser's white doors and roof and its light bar are the game's own. Bodies load side by side, starting 1.5 s after the page opens (or when a Night starts), and any not arrived four seconds later stay code-built for the visit. A machine the frame watch finds too slow gets code-built bodies too, on cars already on screen and on new ones. `scripts/view-realistic-car.ts` draws each beside its faceted body (`docs/trials/realistic-cars.jpg`). A first hatchback crop (about 5 credits) was redone |
| Scooter | `src/render/vehicle-models.ts` | Step-through frame, leg shield, saddle, handlebars, round headlamp and screen, built from boxes and cylinders |
| Wheels, smoke, police light bar | `src/render/car-model.ts` | A tyre with a hub merged into one shape; smoke puffs; red and blue bar lamps flashing on a call |
| Character rig and animation | `src/render/character-rig.ts` | A low-poly figure on a jointed rig (hips, shoulders, elbows, knees): a head a little larger than life with eyes, rounded shoulders on a chest that narrows to the waist, mitt hands, shoes with soles (`scripts/view-people.ts` draws a line-up, as in `docs/trials/people.jpg`). `gaitPose` gives idle, walk and run poses from speed: stride length grows with speed, arms swing against the legs, runners lean and bend their elbows. Seated pose for drivers, tucked pose in the air. One merged geometry per body part, shared between identical looks |
| Generated people: Rosa in her four outfits and eight locals | `public/models/people/*.glb`, `docs/trials/rosa-reference.jpg`, `src/render/generated-people.ts` | Higgsfield on the Plus plan, 2026-12-12. Each is one textured figure of 8,000 triangles on Meshy's 24-bone skeleton with a 1024-pixel texture, about 0.8 MB. **Locals** (25 credits each, 200 in all): Meshy 6 text-to-3D with rigging and a walk, each from the words "A realistic video game character, full body: ..." followed by an age, build, skin, hair and plain clothes (a heavyset man in his fifties in a pale yellow shirt; a young woman in a teal top and white shorts; a tall young man in an orange T-shirt; a woman in her seventies in a lavender cardigan; a bald man in a navy polo shirt; a woman in her forties in a green blouse; a young man in a grey hoodie; a bearded man in a white T-shirt), "standing upright in an A-pose ... no weapons, no logos, no text, no accessories". They share out the wardrobe's 32 Looks in turn and stand at their own heights. **Rosa** (156 credits): text-to-3D gave her a different face in every outfit, so she is drawn once instead, as a reference picture from GPT Image (1 credit: "a fictional woman in her late twenties with medium brown skin ... a straight chin-length black bob haircut with a fringe ... open bright pink bomber jacket ... A-pose ... plain light grey background"), re-dressed in the same picture for the denim jacket, black hoodie and yellow raincoat (1 credit each), and each picture is turned into a figure by Meshy image-to-3D with rigging and a walk (38 credits each). **Clips**: every figure walks with its own Casual_Walk; one RunFast and one Idle_3 clip (8 credits each, Meshy rigging) are shared by all of them, retargeted by `scripts/merge-clips.ts --retarget` (bone turning only, hips scaled to leg length). `scripts/shrink-model.ts` shrinks a file's texture and `scripts/build-person.sh` builds a shipped file from a raw one. The game blends the three clips by ground speed. Low quality and `?models=code` keep the code-built figures, as does any person whose file has not arrived six seconds after the page opens; drivers are always code-built. `scripts/view-generated-cast.ts` draws everyone (`docs/trials/generated-cast.jpg`). Not shipped: a first Rosa trial and two more text-to-3D Rosas (75 credits, plus 8 for a standing clip that stood twisted) |
| Rosa's four outfits | `src/render/protagonist-model.ts` | Pink jacket with a bob; denim jacket with a bun; black hoodie with the hood up; long yellow belted raincoat. They differ in silhouette as well as colour |
| Pedestrians and drivers | `src/render/pedestrian-view.ts`, `src/render/scene.ts` | Looks picked from each person's id: 6 skin tones, 6 hair colours, 6 hair styles (including caps), 5 garments and 10 top colours. A traffic driver is dressed the same way |
| Police officer | `src/render/scene.ts` | Navy uniform shirt with badge and duty belt, black trousers, peaked cap with a gold badge. Seen at the wheel of every cruiser |
| Building façades, windows and street level | `src/render/facade-shader.ts`, `src/render/district-kit.ts` | A shader lays out each wall from its world position, with each District's own spacing: framed windows on the upper floors (dark glass by day, half of them lit at night), a line at every floor, and a street level by District: shopfronts with glass bays, doors and signboards in each shop's own colour in the Marina and on the Motel Strip; slatted roller doors on the Causeway; plank barn doors in white frames in the Backroads. Walls are coloured per building from its District's palette. No geometry and no texture files |
| District kits | `src/render/district-kit.ts`, `src/render/island-view.ts` | **Marina:** pitched roofs along each house's long side, chimneys, striped awnings, moored boats. **Motel Strip:** cornices, rooftop air units and stair houses, neon roof signs and wall blades, railed walkways along every upper floor of the motels. **Causeway:** cornices, water tanks, air units, roof houses, boats on the lagoon. **Backroads:** steep barn roofs, silos, pines. Every prop is placed by a pure function, instanced per kind, and kept off open ground (it has no collider) |
| Hero props | `src/render/hero-props.ts` | **Marina:** a red-and-white lighthouse on rocks in the harbour, with a sweeping beam at night. **Motel Strip:** the Brine Key Motel sign, whose VACANCY flickers. **Causeway:** the KBRN 66.6 radio mast (The Undertow's station), with a blinking warning light. **Backroads:** a wind pump in a swamp pond, its fan turning |
| Sign lettering | `src/render/hero-props.ts` | "BRINE KEY MOTEL", "VACANCY" and "KBRN 66.6", drawn at runtime onto a canvas in the player's own serif system font (Georgia or Times). No font file is shipped |
| Road markings and ground | `src/render/district-kit.ts`, `src/render/island-view.ts` | Dashed centre lines on wide asphalt and the bridge, kept clear of junctions; land in each District's colour, water and sea |
