# 04: On foot and taking vehicles

**What to build:** The Protagonist can get out of a vehicle, walk, and get into or take another one. There are 3–4 vehicle types (e.g. hatchback, muscle car, van, scooter) with clearly different handling, and vehicles take visible damage and eventually stall.

**Blocked by:** 02 Arcade driving

**Status:** done

- [x] Enter and exit vehicles with a single interact action
- [x] Taking a parked or stopped civilian vehicle produces a vehicle-taken Incident
- [x] Each vehicle type has distinct acceleration, top speed and grip
- [x] Damage accumulates from collisions and a badly damaged vehicle stalls
- [x] Facade tests: exiting then entering a different vehicle changes the Protagonist's current vehicle in the snapshot; taking a vehicle emits an Incident with vehicle type and colour

## Comments

- 2026-12-05: Done. Protagonist is driving or on foot (Rapier kinematic character controller). Edge-triggered interact with a latch for sub-frame taps. Four vehicle types with centre of mass at the chassis floor for arcade stability. Damage from per-tick velocity change, ignored while vehicles settle at spawn. Stalled cars drag to a halt and are never offered. ~95 seeded kerbside cars on Brine Key that sleep until touched (steady tick ≈ 0.6 ms). Exit/enter gated on ground speed in any direction (review: sideways slides). `vehicle-taken` Incidents carry type, colour and District.
