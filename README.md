# Static

**A crime caper on Brine Key, where the city talks back.**

Static is a stylised low-poly 3D browser game built for the [Ultimate AI Game Hackathon](https://starfieldlabs.ai/ai-hackathons/ultimate-ai-game-hackathon). You play Rosa "Static" Quintero, a former late-night radio DJ with five Nights to repay a debt. Witnesses describe your car and clothes to the police, and the pirate station The Undertow narrates what you actually did.

**▶ Play: https://static-brine-key.vercel.app** (desktop browser; drive with W A S D)

> **Status:** early build (ticket 01, Skeleton Night). A placeholder vehicle drives on a test ground while the Night clock runs.

## Play locally

Requires Node 22+ and pnpm 9.

```bash
pnpm install
pnpm dev
```

Open the printed URL. Drive with **W A S D** or the arrow keys. Add `?seed=123` to the URL for a repeatable Night.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server with hot reload |
| `pnpm build` | Type-check both configs, then build to `dist/` |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:coverage` | Unit tests with coverage of the simulation core (80% minimum) |
| `pnpm test:e2e` | Browser smoke tests (Playwright) against the production build |
| `pnpm check` | Everything above, as CI runs it |

## Architecture

The game is split in two (see [ADR-0005](docs/adr/0005-simulation-core-separate-from-presentation.md)):

- **Simulation core** (`src/sim`): pure TypeScript, with a fixed 60 Hz timestep and seeded randomness. It has no DOM or three.js. Each tick is a pure function `(world, input) → world`. A dedicated TypeScript config with no DOM types and an architecture test enforce the boundary.
- **Presentation** (`src/render`, `src/ui`, `src/input`, `src/app`): three.js rendering, HUD and input. It reads immutable snapshots and blends between the last two ticks, so motion is smooth at any frame rate.

Everything the game does goes through the **simulation facade**: start a Night from a seed and save, `tick(input)`, `snapshot()`, `drainIncidents()`, `endNight()`. Tests use the same facade, so a seed plus an input sequence always reproduces the same Night.

Design docs: [glossary](GLOSSARY.md) · [decision records](docs/adr/) · [spec and tickets](.scratch/static/).

## How AI is used

This table grows as the build progresses. The hackathon requires it.

| Tool / model | What it did |
|---|---|
| Claude Code (Claude Opus 5.5) | Design interview, glossary, ADRs, spec and tickets; wrote the simulation core, renderer, tests and CI for ticket 01 |

## Licence

Code: MIT. Generated assets are listed with their tool, plan and licence in `ASSETS.md` (from ticket 17).
