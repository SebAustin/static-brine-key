# 03: Grey-box Brine Key

**What to build:** The player drives around a grey-box Brine Key generated in code: a road network and building blocks across the four Districts (the Marina, the Motel Strip, the Causeway and the Backroads), each laid out for its chase style. A minimap and a full map show where they are.

**Blocked by:** 02 Arcade driving

**Status:** done (one criterion awaiting a decision: crossing time)

- [x] Brine Key is generated deterministically from a layout description and a module kit
- [x] All four Districts exist with distinct layouts: a long Causeway, dense Motel Strip, tight Marina lanes with water, Backroads with dirt shortcuts and hiding spots
- [ ] Driving across the island takes about 2–3 minutes. **Not met**: flat out along the Strip is about 35 s, and crossing through the grid is about 1 min. Island size or criterion awaiting a decision.
- [x] Buildings and water have collisions
- [x] A minimap and a full map show roads, Districts and the player's position
- [x] Facade test: the snapshot reports which District the player is in

## Comments

- 2026-12-05: Built. Hand-authored description (roads, water, Districts, hiding spots) + seeded fill of 1,014 buildings, 525 trees, 4 sheds, sea walls and bridge rails. Same island every Night (fixed seed; Math.sqrt not Math.hypot so every engine generates the same island). Instanced rendering, layered ground with polygon offset against z-fighting, minimap + full map (M). `?spawn=x,z,deg` URL option for testing and filming. Review found no road blocked by any obstacle.
