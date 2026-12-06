# 11: Tail Job

**What to build:** A Tail asks the player to follow a target vehicle to its destination without being spotted: too close and the target becomes suspicious, too far and it's lost.

**Blocked by:** 09 Getaway Job and money

**Status:** done

- [x] The target drives a seeded route with deterministic behaviour
- [x] A suspicion meter rises when the player is too close or in clear view for too long
- [x] The Job fails if suspicion maxes out or the target is lost for too long
- [x] Facade tests: following at a sensible distance succeeds; tailgating raises suspicion to failure

## Comments

- 2026-12-05: Done. Tail offers come from the same seeded generator (Getaway/Snatch/Tail in thirds). The car waits parked just up the street from the marker (≈45 m) and moves off once she is within 70 m, so she never starts out losing it. It then drives as traffic on a deterministic shortest route (police routing, Dijkstra cached per destination) to a destination that is never shown. The progress watchdog reroutes it along that route, and population upkeep never clears it while the Job runs. Suspicion runs 0–1: +0.3/s within 15 m, +0.05/s within 30 m with clear line of sight, −0.06/s otherwise. Fails when it is full (spotted), after 20 s more than 100 m behind (lost), or on a wreck, arrest or dawn. Success when the car arrives: payout + 20% if peak suspicion < 0.5 + 20% if peak Heat ≤ 40. HUD: objective line plus a red suspicion meter, with "find it" and "don't lose it" wording.
- Mutation-checked: the too-close rate, the lost rule, the clean-suspicion share, the arrival and the route (always taking the first exit fails every crossroads seed and the Brine Key run). The watchdog's rerouting of the Tail car is guarded by review only.
- Known gap: with ambient traffic, the existing traffic AI can gridlock at a junction (seen on seed 3 in the Motel Strip); a jammed Tail car just waits, so the Job can stall until the jam clears or dawn. It is the same traffic weakness noted in ticket 05; the Brine Key routing test runs without ambient traffic for that reason.
- Review fixes: a stuck Tail car is always rerouted along its route (never cleared for being out of her sight, which is where a good tail keeps it); it moves off only when she is behind it or slower than 6 m/s, so she cannot plough into it; its route never U-turns except at a dead end, and arrival counts within 12 m (either lane); getting into the Tail car fails the Job at once as spotted. These four are guarded by review, not tests. Note: generating Jobs in thirds changed which offers each seed shows (seeded offers are not pinned anywhere else).
