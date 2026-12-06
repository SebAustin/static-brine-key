# 12: Nights and The Debt

**What to build:** Play is structured into Nights: a dusk-to-dawn clock of about 20–30 minutes with lighting that changes across it. The Protagonist has five Nights to repay The Debt, with the amount and Nights remaining always visible. Early Nights unlock Districts and Job types. Progress saves to the browser. Repaying The Debt triggers the ending and unlocks Free Nights; failing to repay triggers the failure ending.

**Blocked by:** 09 Getaway Job and money

**Status:** done

- [x] The Night clock drives lighting from dusk to dawn and ends the Night
- [x] The Debt and Nights remaining are always on the HUD
- [x] Each of the first Nights unlocks a District or Job type
- [x] Progress saves automatically to local storage; Continue, New Game and reset work from the title screen
- [x] Both endings exist, and Free Nights unlock after the success ending
- [x] A Night summary screen shows money earned, Jobs done and peak Heat
- [x] Money can be spent on resprays, outfits and vehicle upgrades
- [x] Facade tests: repaying The Debt before Night 5 ends produces the success ending; failing produces the failure ending; save and reload round-trips progress

## Comments

- 2026-12-06: Done. Save v2 (`night`, `money`, `debt`, `ending`, `upgrades`) with pure rules in `src/sim/save.ts`: `repay` (never more than she has or owes; clearing it → `repaid`), `settle` (after Night 5 with money owed → `failed`), `buyUpgrade` (engine $1,500 = +20% power, +10% top speed; armour $1,000 = ×1.6 durability), `parseSave` (validates untrusted JSON, upgrades v1). The Debt is $6,000 over 5 Nights; repaying is a choice at dawn so money can also go on resprays ($150), outfits ($40, new) and upgrades.
- Unlocks (`src/sim/unlocks.ts`): Night 1 Motel Strip + Getaway, 2 + Marina + Snatch, 3 + Causeway + Tail, 4+ Backroads. `nightLayout` barricades roads into closed Districts (striped roadblocks, physics walls) and cuts the drivable road network 6 m short of them, so traffic, police and Jobs never go there; traffic U-turns at dead ends. The map hatches closed Districts. Spawns are only in open ones.
- Presentation: the title screen (Continue / New game / two-press Reset), the HUD Debt line, the dawn summary (stats, Repay, upgrades, Next Night), both endings, autosave to `localStorage` at dawn and on every purchase. Each Night is a fresh page load into the next save. `?seed=`/`?spawn=` runs skip the title and save nothing; `__static.dawn()` jumps to dawn (used by the new e2e test).
- Tests: facade (both endings, dawn-of-Night-5 repay, partial payments, save round-trip and v1 migration, Night summary, unlocks, a roadblock stops her car, Night 1 traffic soak, upgrades), save-store, panel text, and a full title → dawn → summary → Night 2 → Continue → Reset e2e run. Brine Key traffic and Job tests that assume the whole island now use a Night 4 save.
- Known gaps: the dead-end U-turn is guarded by review (the watchdog already clears jammed cars out of her sight, so the soak passes without it). On foot she might slip past a roadblock where there is open ground beside the road. Saves are written at dawn only, so quitting mid-Night loses that Night's progress.
- Review fixes: a reload on the summary after Night 5 now reopens that dawn (repay, then the ending), so the deadline can't be dodged; the Night layout is applied once (handing a Night's layout back is a no-op, so no doubled roadblocks); road pieces can no longer run past a road's end; saves must have money ≥ 0 and debt = 0 exactly when repaid; v1 saves past Night 5 come back at Night 5; focus moves to Next Night when Repay or an upgrade button goes away; overlays are `role="dialog"`; the map keys ignore input behind a screen; a Job abandoned at dawn counts as failed in the summary; sandbox runs clear the autostart flag. New e2e runs cover the dodge-proof last dawn, the failure ending → Start over, and the success ending → Free Night. Still open: overlays do not trap focus; parked cars remain inside closed Districts.
