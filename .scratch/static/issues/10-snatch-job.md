# 10: Snatch Job

**What to build:** A Snatch asks the player to take a marked item or vehicle unseen and deliver it to a drop-off. Being witnessed during the take raises the stakes; staying unseen pays a bonus.

**Blocked by:** 09 Getaway Job and money

**Status:** done

- [x] The target is marked and the drop-off is shown once the item or vehicle is taken
- [x] Being witnessed during the take is reflected in the payout and Heat
- [x] The Job fails if the target is destroyed or the Protagonist is arrested
- [x] Facade tests: an unseen take-and-deliver pays the full bonus; a witnessed take produces Reports and a lower payout

## Comments

- 2026-12-05: Done. The Snatch target is a marked vehicle (not an item): it reuses theft, Witnesses and Reports, so a witnessed take raises Heat and files Reports by the usual rules. Generated 50/50 with Getaways from the Jobs' RNG stream; the target parks at a kerb spot (clear of parking, services, water) when the Job is accepted, never in teal. The objective points at the car; the drop-off appears only once she is in it. Pay: payout × max(0.5, 1 − 0.15 × take Witnesses); bonus 20% for an unseen take + 20% for peak Heat ≤ 40. Delivery needs Heat 0 (as for every drop-off). Fails on a wrecked/missing marked car, arrest or dawn. `ActiveJob.crewVehicleId` became `vehicleId` (crew car or marked car). Mutation-checked: the witnessed cut, the unseen share, the wreck failure, carrying the take's Witness count, and hiding the drop-off each fail a test when removed.
- Review fixes: markers sit ≥ 40 m from the work spot; the marked car parks only once its kerb spot is clear of vehicles (6 m) and of her (4 m), waiting otherwise; a Snatch that fails before the take clears its untaken car away (no leftover car for the next restock to spawn onto); the wreck Heat penalty applies only once she is driving the Job's car; the HUD shows the reduced pay after a witnessed take. Mutation-checked: the clear-away and the spawn-clearance rules each fail a test when removed.
