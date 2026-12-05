# 02: Arcade driving

**What to build:** The player drives one car on the test ground with responsive arcade handling: throttle, brake, steering, handbrake drifts. A chase camera keeps the road ahead readable. Keyboard and gamepad both work through a device-agnostic input action set.

**Blocked by:** 01 Skeleton Night

**Status:** ready-for-agent

- [ ] Rapier runs inside the simulation core on the fixed tick; the car uses our own raycast vehicle model
- [ ] Handbrake turns produce controllable drifts
- [ ] Keyboard and gamepad map to the same input actions
- [ ] The chase camera follows smoothly and looks further ahead at speed
- [ ] Facade tests: holding throttle accelerates the car to its top speed; steering at speed turns it; the car collides with a static obstacle
- [ ] The smoke test drives forward and the car's position changes
