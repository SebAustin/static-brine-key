# 01: Skeleton Night

**What to build:** A judge opens the deployed web link and sees a flat test ground rendered by three.js, driven by the simulation core ticking at a fixed 60 Hz through the simulation facade. This proves the whole path (facade, presentation layer, tests, CI, deploy) before any gameplay exists. See spec: Architecture.

**Blocked by:** None (can start immediately)

**Status:** in-progress (all criteria met except the Vercel deploy and running CI on GitHub, which need a remote and your go-ahead)

- [ ] The game builds with Vite + TypeScript and deploys to Vercel as a public link
- [x] The simulation core has no rendering or DOM imports (enforced by a lint rule or build check)
- [x] The facade can start a Night from a seed and save, advance a tick given input, return a snapshot, drain Incidents and end the Night
- [x] A Vitest test proves determinism: same seed and inputs give identical snapshots
- [x] Rendering interpolates between fixed ticks
- [x] A Playwright smoke test loads the build and confirms the canvas renders
- [x] CI runs unit tests and the smoke test on every push
- [x] The README explains how to run the game locally
