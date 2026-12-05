# 13: Bot test runs

**What to build:** Scripted bots play thousands of seeded Nights headlessly through the simulation facade and check that the game never breaks: no softlocks, every Job resolves, Heat always cools and every Night ends. A short run happens in CI on every push.

**Blocked by:** 12 Nights and The Debt

**Status:** ready-for-agent

- [ ] Bots use the same input actions as players and run without rendering
- [ ] Invariants checked: every Night ends; every accepted Job reaches success or failure; Heat reaches zero after long enough out of sight; money never goes negative unexpectedly; no entity leaves the world bounds
- [ ] A failure reports the seed and tick so it can be replayed
- [ ] CI runs a short batch; a longer batch can be run locally
- [ ] Run statistics (Jobs completed, average Heat) are printed for the video and README
