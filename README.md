# Static

**A crime caper on Brine Key, where the city talks back.**

Static is a stylised low-poly 3D browser game built for the [Ultimate AI Game Hackathon](https://starfieldlabs.ai/ai-hackathons/ultimate-ai-game-hackathon). You play Rosa "Static" Quintero, a former late-night radio DJ with five Nights to repay a debt. Witnesses describe your car and clothes to the police, and the pirate station The Undertow narrates what you actually did.

**▶ Play: https://static-brine-key.vercel.app** (desktop browser)

> **Status:** early build (ticket 03, grey-box Brine Key). A placeholder hatchback drives and drifts across a grey-box Brine Key, with a minimap and a full map, while the Night clock runs.

| Action | Keyboard | Gamepad |
|---|---|---|
| Accelerate | W / ↑ | Right trigger |
| Brake / reverse | S / ↓ | Left trigger |
| Steer | A D / ← → | Left stick |
| Handbrake (drift) | Space | A or right bumper |
| Interact | E | Y |
| Map | M (Esc closes) | |

## Play locally

Requires Node 22+ and pnpm 9.

```bash
pnpm install
pnpm dev
```

Open the printed URL. Add `?seed=123` to the URL for a repeatable Night.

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

## Architecture

The game is split in two (see [ADR-0005](docs/adr/0005-simulation-core-separate-from-presentation.md)):

- **Simulation core** (`src/sim`): TypeScript with a fixed 60 Hz timestep and seeded randomness. It has no DOM or three.js. Gameplay state is immutable and each tick produces a new one. Physics is [Rapier](https://rapier.rs)'s deterministic build, giving bit-identical results on every platform. Rapier's world is the one mutable object, owned by the facade and copied into immutable state after every tick. Cars use Rapier's raycast vehicle with our own arcade layer on top: engine taper to top speed, steering that softens with speed, brake-to-reverse, and a handbrake that drops rear grip for drifts. A dedicated TypeScript config with no DOM types and an architecture test enforce the boundary.
- **Presentation** (`src/render`, `src/ui`, `src/input`, `src/app`): three.js rendering, HUD and input. It reads immutable snapshots and blends between the last two ticks, so motion is smooth at any frame rate.

**Brine Key** (`src/sim/brine-key`) is a hand-written description of roads, water and the four Districts: the Marina, the Motel Strip, the Causeway and the Backroads. Seeded generation then places about 1,000 buildings, 500 trees, hiding-spot sheds and sea walls, clear of every road and stretch of water. The seed is fixed, so it is the same island every Night. Tests check that nothing sits on a road or in the water, that every water edge is walled except where a road crosses, and that each District has its intended character. The renderer draws each kind of obstacle as one instanced mesh, and the maps copy from a single pre-drawn image of the island.

Everything the game does goes through the **simulation facade**: start a Night from a seed and save, `tick(input)`, `snapshot()`, `drainIncidents()`, `endNight()`. Tests use the same facade, so a seed plus an input sequence always reproduces the same Night.

Design docs: [glossary](GLOSSARY.md) · [decision records](docs/adr/) · [spec and tickets](.scratch/static/).

## How AI is used

This table grows as the build progresses. The hackathon requires it.

| Tool / model | What it did |
|---|---|
| Claude Code (Claude Opus 5.5) | Design interview, glossary, ADRs, spec and tickets. Wrote the simulation core, renderer, tests and CI (ticket 01), the arcade vehicle model, gamepad input and chase camera (ticket 02), and the Brine Key generator, island renderer and maps (ticket 03). Tuned handling against a scripted handling report |

## Licence

Code: MIT. Generated assets are listed with their tool, plan and licence in `ASSETS.md` (from ticket 17).
