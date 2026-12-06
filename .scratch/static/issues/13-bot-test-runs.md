# 13: Bot test runs

**What to build:** Scripted bots play thousands of seeded Nights headlessly through the simulation facade and check that the game never breaks: no softlocks, every Job resolves, Heat always cools and every Night ends. A short run happens in CI on every push.

**Blocked by:** 12 Nights and The Debt

**Status:** done

- [x] Bots use the same input actions as players and run without rendering
- [x] Invariants checked: every Night ends; every accepted Job reaches success or failure; Heat reaches zero after long enough out of sight; money never goes negative unexpectedly; no entity leaves the world bounds
- [x] A failure reports the seed and tick so it can be replayed
- [x] CI runs a short batch; a longer batch can be run locally
- [x] Run statistics (Jobs completed, average Heat) are printed for the video and README

## Comments

- 2026-12-06: Done. `src/bots/`: `navigator.ts` (shortest path over the Night's drivable graph, steering at the next junction, keep-right, braking for anything close ahead, backing out when pinned; on foot, walking the roads and detouring round obstacles), `bot.ts` (one `PlayerInput` per tick: takes Jobs, follows each objective, resprays when hot, bails out of wrecks or cars going nowhere and never re-boards them, occasional careless detours), `run.ts` (`playNight`/`playCampaign` with per-tick invariants and stats; violations carry campaign, seed, Night and tick; an optional trace hook). The facade gained `nightSeconds` for shortened bot Nights (the game is always 25 minutes). CLI: `pnpm bots` (`--campaigns`, `--first`, `--night-seconds`, `--seed/--night`). CI: `tests/bots` (a five-Night campaign, two full-island Nights, exact replay) plus a `pnpm bots --campaigns 1` stats step.
- Bugs found by the bots and fixed, each with a regression test that fails without the fix: (1) a driven car that fell asleep in Rapier never woke for throttle or brake (stuck against a wall, she could not reverse away) → pedals wake the body; (2) police units wedged out of her sight never moved again, so a chase could stall for ever → a police progress watchdog stands down units that make no progress for 30 s out of sight.
- Other bot findings were bot limitations (circling a goal junction, reversing while "holding still", re-boarding an abandoned car, walking into buildings), fixed in the bot.
- Latest batch: 12 campaigns / 60 Nights / 600 game minutes, all invariants held; 122 Jobs started, 9 completed, 90 arrests, 674 Reports, average Heat 10.9.
- Known gap: the bots are poor drivers, so Getaway and Tail completions are rare in batches; the softlock check is "no movement for 240 s", which a deliberately patient player could also trigger.
- Review fixes: the Heat-cools invariant now uses the simulation's own last-alert tick (exposed as `snapshot.heatAlertTick`), so an alarm or a crime at full Heat that restarts the cool-down without raising Heat is no longer a false failure; `createWorld` validates `nightSeconds` too.
