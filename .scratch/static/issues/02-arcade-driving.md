# 02: Arcade driving

**What to build:** The player drives one car on the test ground with responsive arcade handling: throttle, brake, steering, handbrake drifts. A chase camera keeps the road ahead readable. Keyboard and gamepad both work through a device-agnostic input action set.

**Blocked by:** 01 Skeleton Night

**Status:** done

- [x] Rapier runs inside the simulation core on the fixed tick; the car uses our own raycast vehicle model
- [x] Handbrake turns produce controllable drifts
- [x] Keyboard and gamepad map to the same input actions
- [x] The chase camera follows smoothly and looks further ahead at speed
- [x] Facade tests: holding throttle accelerates the car to its top speed; steering at speed turns it; the car collides with a static obstacle
- [x] The smoke test drives forward and the car's position changes

## Comments

- 2026-12-05: Done. Rapier deterministic build + raycast vehicle with an arcade layer (engine taper, speed-scaled steering, brake-to-reverse, handbrake drops rear side grip). Handling: 0→100 km/h ≈ 4 s, top ≈ 150 km/h, 100→0 in ≈ 31 m; handbrake turns rotate ~3.5× a grip turn. Facade gained `dispose()` (review: WASM leak). `pnpm handling` prints the numbers.
