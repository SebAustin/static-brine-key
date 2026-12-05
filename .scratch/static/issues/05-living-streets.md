# 05: Living streets

**What to build:** Brine Key feels alive: ambient traffic follows the road network and pedestrians walk the pavements in every District. These are the population Witnesses will come from.

**Blocked by:** 03 Grey-box Brine Key

**Status:** done

- [x] Traffic follows lanes, stops at junctions and avoids collisions with deterministic steering
- [x] Pedestrians walk pavements and react to a speeding vehicle by moving away
- [x] Population density differs per District
- [x] Traffic and pedestrians only exist near the player, for performance
- [x] Facade test: with a fixed seed, traffic and pedestrian positions are reproducible

## Comments

- 2026-12-05: Done. Road graph with junctions; traffic = physics cars with a deterministic AI driver (right-hand lanes by pure pursuit, District speed limits, slowing for turns and while still turning, stop-and-go junctions with first-come right of way that the cleared car holds until through, safe gap to vehicles/Rosa/pedestrians); progress watchdog re-routes or clears stuck traffic; wrecked and abandoned cars cleared out of sight. Pedestrians: pavement agents that dive to the building line from fast cars; spawn clear of junctions. Ring spawning with per-District density. Carjacking stopped traffic ejects a fleeing driver. Parked cars moved half onto the kerb, spawns into lanes.
- Soak (review): 24 simulated minutes across six spawns: no gridlock, 2 minor scrapes, ≤0.5 m corner-cutting on the narrowest lanes. Known gap: traffic queues behind a car blocking its lane (e.g. Rosa's) rather than overtaking.
