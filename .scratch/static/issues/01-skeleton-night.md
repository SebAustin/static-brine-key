# 01: Skeleton Night

**What to build:** A judge opens the deployed web link and sees a flat test ground rendered by three.js, driven by the simulation core ticking at a fixed 60 Hz through the simulation facade. This proves the whole path (facade, presentation layer, tests, CI, deploy) before any gameplay exists. See spec: Architecture.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The game builds with Vite + TypeScript and deploys to Vercel as a public link
- [ ] The simulation core has no rendering or DOM imports (enforced by a lint rule or build check)
- [ ] The facade can start a Night from a seed and save, advance a tick given input, return a snapshot, drain Incidents and end the Night
- [ ] A Vitest test proves determinism: same seed and inputs give identical snapshots
- [ ] Rendering interpolates between fixed ticks
- [ ] A Playwright smoke test loads the build and confirms the canvas renders
- [ ] CI runs unit tests and the smoke test on every push
- [ ] The README explains how to run the game locally
