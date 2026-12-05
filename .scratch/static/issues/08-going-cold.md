# 08: Going cold

**What to build:** Respray shops and wardrobe stashes appear on the map. Respraying the vehicle, swapping vehicles or changing outfit makes matching Reports stale, so the player can outsmart the police instead of only outrunning them.

**Blocked by:** 07 Heat and police

**Status:** done

- [x] Respray shops change the current vehicle's colour for a fee; wardrobe stashes change the outfit
- [x] Reports whose description no longer matches go stale and stop contributing to Heat
- [x] Using a respray shop while police are watching doesn't work
- [x] Both are shown on the map and minimap
- [x] Facade tests: after a respray, Reports describing the old colour are stale and Heat decays; changing outfit makes on-foot Reports stale

## Comments

- 2026-12-05: Done. One respray shop and one wardrobe stash per District (placed by road index in the Brine Key description, parking kept 18 m clear). Respray: driving, under 1.5 m/s within 4 m of the bay, $150, new colour not in any active Report; refused while any police unit has line of sight, or without the money. Wardrobe: on foot within 2.5 m, new outfit not in any active Report. Snapshot Reports carry `stale` (expired, settled, or no longer matching her vehicle type+colour or outfit). Heat skips the 20 s cool-down delay when no active Report matches her. Markers on minimap, full map (with legend) and in 3D; HUD prompt explains a refused respray. Mutation-checked: removing the immediate cooling or the watched refusal fails a test.
- Review fixes: Heat skips the delay only when she matched a Report after the last alert and no longer does (a Witness's wrong description earns no shortcut); a refused service no longer swallows interact (she can still get out); on foot a reachable vehicle is offered before a stash; the stash also refuses while police watch; the respray re-checks the fee. Known gap: no seed was found where every Witness misreports, so the "misremembered Reports keep the delay" rule is guarded by code review. Stale is judged the way police judge her (vehicle while driving, outfit on foot), so a car Report reads stale while she is on foot.
