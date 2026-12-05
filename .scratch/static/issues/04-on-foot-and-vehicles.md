# 04: On foot and taking vehicles

**What to build:** The Protagonist can get out of a vehicle, walk, and get into or take another one. There are 3–4 vehicle types (e.g. hatchback, muscle car, van, scooter) with clearly different handling, and vehicles take visible damage and eventually stall.

**Blocked by:** 02 Arcade driving

**Status:** ready-for-agent

- [ ] Enter and exit vehicles with a single interact action
- [ ] Taking a parked or stopped civilian vehicle produces a vehicle-taken Incident
- [ ] Each vehicle type has distinct acceleration, top speed and grip
- [ ] Damage accumulates from collisions and a badly damaged vehicle stalls
- [ ] Facade tests: exiting then entering a different vehicle changes the Protagonist's current vehicle in the snapshot; taking a vehicle emits an Incident with vehicle type and colour
