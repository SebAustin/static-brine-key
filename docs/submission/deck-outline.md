# Deck outline

Twelve slides, to be exported as a PDF. Each slide has one point, the picture that carries it, and the proof behind it. Pictures named `NN-…` are in [docs/screenshots](../screenshots).

| # | Slide | The one point | Picture | Proof to cite |
|---|---|---|---|---|
| 1 | **Static** | A crime caper on Brine Key, where the city talks back. Play link, large. | `02-pelican-pier-dusk` | https://static-brine-key.vercel.app |
| 2 | **The idea** | Open-world crime games react to you with a wanted level. Static reacts with words: the radio reports what you actually did. | `10-dawn-news` | The Dawn News is built only from the Night's Incidents |
| 3 | **A Night** | Drive, walk, take cars, run Jobs, get home before dawn. Five Nights to repay $6,000. | `03-marina-night` | Three Job types, four vehicle types, two endings, Free Nights |
| 4 | **Being seen is the danger** | Witnesses file Reports of your car, its colour and your clothes. Police hunt the description, not you. Change it and the trail goes cold. | `08-five-star-search`, `11-map` | No guns (ADR-0004); respray shops and wardrobe stashes |
| 5 | **The city talks back** | Dex Marlow breaks into the music after a Job, an arrest or an escape. The Dawn News recaps the Night. All voiced and subtitled. | A frame from the video with a Dex subtitle on screen | At most six segments a Night; a Live or Pre-written badge on every line |
| 6 | **AI in the game, kept honest** | The model writes words only. Facts in, checked lines out, a spending cap, and a pre-written line whenever anything fails. | Diagram: Incident log → request of enums and numbers → model → line checks → radio, with the fallback path | ADR-0002, ADR-0006; `?ai=off` plays the same |
| 7 | **A place, not a map** | Brine Key is modelled on a Gulf Coast barrier town: sodium lamps, a Landmark per District, seeded Weather. | `04-squall`, `06-refinery-from-the-causeway` | ADR-0007; every name on every sign is invented |
| 8 | **AI built it** | Every design document, line of code and test was written with coding agents, ticket by ticket. From ticket 07 on, a second agent reviewed each change before it shipped, and the ticket records what it found. | The ticket list, with one "Found in review" section open | 24 tickets; README "How AI is used" |
| 9 | **Architecture** | A deterministic simulation core, separate from presentation. Same seed and inputs, same Night. | Diagram: input → simulation (60 Hz, seeded, no DOM) → immutable snapshot → renderer, HUD, audio, Broadcasts | ADR-0005; the architecture test enforces it |
| 10 | **It is tested like software** | Bots play whole five-Night campaigns and check invariants every tick. They found two real bugs. | Terminal output of `pnpm bots` | 403 unit tests, 97.7% coverage of the core, 25 browser tests in three engines, CI on every push |
| 11 | **It runs anywhere** | 60 fps in every District at peak Heat, a 1.9 MB download before the first frame, three browser engines. | The Performance table from the README | `pnpm perf`; nothing to install |
| 12 | **Play it** | The link again, the repository, and what is next. | `09-causeway-dawn` | Repository, licence (MIT), video link |

## Notes for building the slides

- **One picture per slide, full bleed**, with the point as a single line over it. The table's "proof" goes in small type at the foot.
- **Slides 6 and 9 need diagrams** that do not exist yet. Both are simple left-to-right flows of four or five boxes.
- **Slide 5's picture comes from the video recording**, since a Dex subtitle only appears during play.
- **What is next** (slide 12), honestly: generated 3D models for vehicles and people, mirror reflections on wet roads, weather that affects grip.
