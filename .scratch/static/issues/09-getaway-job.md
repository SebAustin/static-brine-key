# 09: Getaway Job and money

**What to build:** The player picks up a Getaway from a marker: collect a crew at a building, then shake off the police and reach a safe drop-off. This ticket also builds the Job framework every Job uses: markers, clear success and failure, payout toward money, and a clean-work bonus for few Witnesses and low Heat.

**Blocked by:** 07 Heat and police

**Status:** done

- [x] Jobs are offered via map markers, and accepting one shows its objective on screen
- [x] A Getaway succeeds on reaching the drop-off with Heat cooled, and fails if the crew vehicle is wrecked or the Protagonist is arrested
- [x] Success pays money plus a clean-work bonus; failure costs time or Heat but does not end the Night
- [x] Job start, completion and failure each emit an Incident
- [x] Job locations and details vary by seed
- [x] Facade tests: a scripted successful Getaway increases money; an arrest mid-Job fails it

## Comments

- 2026-12-05: Done. Job framework in `src/sim/jobs.ts`: up to 3 seeded offers (pavement marker, crew pickup and drop-off in lanes, ≥350 m apart, clear of services), own RNG stream split from the seed so world randomness is unchanged; fixed sites for tests come back after the restock wait. Accept with interact within 6 m (on foot or nearly stopped). Getaway: crew boards after 1.5 s stopped at the pickup in a non-scooter car → alarm (Heat ≥ 40, a caller Report of the car at confidence 1, `crew-collected` Incident); success at the drop-off in the crew car with Heat 0 → payout + 20% per clean-work share (≤ 2 Witnesses; peak Heat ≤ 40). Failure: arrest, or the crew car wrecked/gone (+20 Heat). Restock 30 s after success, 60 s after failure (the time cost). HUD Job panel + result banner, map/minimap diamonds and objective ring with an edge pointer, 3D beams. Mutation-checked: Heat-at-drop-off, arrest failure, wreck failure and the scooter rule each fail a test when removed.
- Found while testing: on seed 11 a fleeing pedestrian walked through a stopped traffic car (fleeing walkers ignore vehicles). Pre-existing; exposed when Job generation briefly shared the world RNG. Fixed here only by giving Jobs their own stream; the walker bug is a separate follow-up.
- Review fixes: on foot, a Job marker within reach is offered before a nearby car (pressing E by a parked car no longer carjacks it); markers keep clear of parked cars, water and her position; the crew car is never cleared by population upkeep while the Job runs; no accepting after dawn, and `endNight` fails an open Job with reason `dawn` so every `job-started` has an ending; Job beacons free their GPU resources on dispose.
