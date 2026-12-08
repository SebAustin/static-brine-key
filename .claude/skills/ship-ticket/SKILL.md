---
name: ship-ticket
description: Take a Static ticket from `.scratch/static/issues/NN-*.md` to production. Use when the user says "start ticket NN", "do the next ticket", or asks to ship, deploy or finish a ticket.
---

# Ship a ticket

A ticket is shipped when it is live on Vercel, the live browser suite is green in three engines, and CI is green on the pushed commit. Work through the steps in order; each ends on its **done** line.

## 1. Read the ticket

Read `.scratch/static/issues/NN-*.md`: the acceptance boxes, **Blocked by**, and **Status**. Read `GLOSSARY.md` for the words the ticket uses.

**Done:** every blocking ticket is marked done, and you can name the test or measurement that will prove each acceptance box.

## 2. Build it

Keep `src/sim` deterministic and free of presentation imports (`tests/architecture.test.ts` enforces this, comments included). Add unit tests under `tests/` and browser tests under `e2e/` for what the ticket adds.

**Done:** `pnpm check` passes (typecheck, unit tests, build, Chromium e2e), and `pnpm test:coverage` keeps `src/sim` at 80% or more.

## 3. Get it reviewed

Dispatch reviewer subagents on the diff (`git diff main...` or the uncommitted diff), with `CODING_STANDARDS.md`. Tell them which commands they may run; a reviewer waiting on a permission prompt stalls until the user answers it.

For anything a player sees or does, look and play yourself, against `pnpm preview`:
- `pnpm screenshots` retakes the fixed views in `docs/screenshots/`. Look at each picture of anything the ticket could have touched; moving things (traffic, rain, flames) make every file differ a little between runs, so `git status` cannot tell you which ones matter. Pictures 12 onward exist only for this: each is a view that caught a real bug. Add a view when a ticket adds something no picture shows.
- `pnpm play` plays a first visit with the keyboard and fails on a console error or a step that goes wrong. Its pictures go to `test-results/play/`.
- `pnpm play:job` has the scripted bot play Jobs through the browser by pressing keys (`--night 2` offers a Snatch, done partly on foot). Read its log and look at the picture of each stage; use it for any change to Jobs, walking, prompts or the HUD.

Wrong axes, mirrored signs, lamps standing in roads and Job beams dulled to grey have only ever been caught by eye.

**Done:** every finding is fixed or answered with a reason, the screenshots of what the ticket touched have been looked at, `pnpm play` passes, and `pnpm check` passes again.

## 4. Engines and performance

Run `E2E_BROWSERS=chromium,webkit,firefox pnpm test:e2e` (install with `pnpm exec playwright install webkit firefox` once). For render or simulation changes, run `pnpm perf` against `pnpm preview` and compare with the README's Performance tables.

**Done:** all three engines pass; frame rate and draw calls are no worse than the README's tables, or the README says why.

## 5. Record it

Tick the ticket's boxes, set **Status:** done, and add a short notes section (what changed from the plan, known gaps). Update the README's status line and any section the ticket changes; update `ASSETS.md` for any asset.

**Done:** the ticket file, README and ledger describe what was actually built.

## 6. Commit and push

Commit on `main` with a conventional message, `<type>: <summary> (ticket NN)`, a body of player-facing bullets, and the `Co-Authored-By` line. Never commit `.env.local`. Push.

**Done:** `git status` is clean and `main` is pushed.

## 7. Deploy and test live

Run `vercel deploy --prod --yes`, then:

```bash
E2E_BASE_URL=https://static-brine-key.vercel.app E2E_BROWSERS=chromium,webkit,firefox pnpm test:e2e
```

Production secrets (`BROADCAST_SIGNING_KEY` and the AI keys) are set in Vercel by the user; ask them to add any new one rather than adding it yourself.

**Done:** the live suite passes in all three engines (`N passed`, none failed or flaky).

## 8. Confirm CI

Watch the run for the pushed commit (`gh run watch` or `gh run list --commit <sha>`). Both jobs, `check` and `engines`, must pass.

**Done:** CI reports success for the pushed commit. Then report to the user: what shipped, the numbers, what was found in review, and what is unverified.

## Gotchas

- One ticket per session. Scratch scripts and what you learned about the island do not survive a long session's summary; `pnpm layout` prints where everything is (Districts, a spawn in each, water, roads, services, Landmarks) and the test switches.
- Chromium tests render in software. A heavier frame shows up as Night-start timeouts when tests run in parallel; a test that passes alone is not flaky, it is slow. Find what made the frame heavier.
- If no CI run exists two minutes after a push, check https://www.githubstatus.com before anything else: Actions outages drop runs silently.
- `?heat=100` is for measuring and filming a search, not a chase or an arrest. It raises Heat with no Witness Report, so the police go to where the alarm was but have no description to match: they never pursue or arrest, and Heat cools (`tests/sim/heat.test.ts` pins this down). A real chase needs a real crime in front of a Witness.
- `pnpm listen` records ten seconds of ambience in each District to `test-results/listen/`. Levels are not ears: tell the user which recordings to hear.

- Each Night is a fresh page load; tests drive the game through `window.__static` (`snapshot`, `stats`, `frameWork`, `paused`, `dawn`, `cue`). URL switches for tests: `?seed=`, `?spawn=x,z,heading`, `?heat=0..100`, `?grade=`, `?ai=off&music=off&broadcasts=off`.
- Vite will not run two preview servers for one project: to compare two builds, serve the second `dist` with `python3 -m http.server`.
- The in-app browser pane is throttled when hidden: take timings and GPU checks from headless Playwright, not from the pane.
- `tsx` injects `__name` into functions, which breaks `page.evaluate(fn)` in `scripts/`: pass the page code as a string.
