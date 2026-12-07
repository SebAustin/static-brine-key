# 22: Ambient sound bed

**What to build:** Brine Key can be heard. A bed of ambient sound follows where the Protagonist is and what she is doing: surf along the seawall, wind on the Causeway, a hum of distant traffic in town, insects in the Backroads, and it is muffled inside a vehicle. It sits under the music and the voices and has its own volume setting.

**Blocked by:** 18 Settings and accessibility

**Status:** done

- [x] Surf, wind and traffic hum are synthesised in the browser, like the music
- [ ] Gulls, cicadas and a distant ship horn are short generated loops (not done: all three are synthesised for now, see notes)
- [x] The mix changes by District and by distance to the water, and cross-fades without clicks
- [x] Sound is muffled while driving and clear on foot
- [x] Ambient sound has its own volume slider, obeys pause and the tab being hidden, and can be switched off by URL for tests (as music can)
- [x] The initial download stays under the performance ticket's budget

## Notes

- What plays where is a pure function of District, position and whether she is driving, so it can be unit tested without audio.

### What was built

- **The decision** (`src/audio/ambient-mix.ts`): each District has its own voice (traffic on the Motel Strip, wind on the Causeway, insects in the Backroads, gulls and a ship's horn at the Marina). Surf fades out 140 m from the water. Gulls call at dusk and dawn and roost at night; insects are loudest in the dark; the town's hum drops in the small hours. Driving fast adds wind.
- **The sound** (`src/audio/ambience.ts`): surf, wind, traffic and insects are shaped noise that plays all the time; gulls and the horn are short synthesised calls scheduled now and then. Everything passes through one filter that closes inside a vehicle.
- **Settings:** a fifth volume slider, Ambience, at 70% by default. `?ambience=off` silences it for a visit.
- **Download:** no files added; it is all synthesised.

### Changed from the plan

- **Nothing was generated.** One 10-second generated loop was quoted at 2.5 credits (7.5 for the three), and the account held 0.31. Gulls, insects and the horn are synthesised instead, behind the same mix, so a recorded loop can replace any of them later.

### Found in review

- A Night that ended before any key press or click built the whole sound bed just to throw it away. Fixed.
- Each gull cry after the first started at the wrong pitch. Fixed.
- A failed shutdown of the audio could have raised an unhandled error. Fixed.

### Known gaps

- A player who only ever uses a gamepad hears no ambience, because browsers need a key press or click before audio may start. The radio has the same limit.

- **Nobody has listened to it.** The levels were measured in a headless browser (RMS 0.02 to 0.08 of full scale across five places, peak under 0.3, no clipping), which shows it is audible and not distorted, not that it sounds good. The synthesised gulls are the most likely to sound artificial.
- The bed does not duck under Dex or Rosa; it is simply mixed low.
- It is not positional: surf is equally loud in both ears whichever side the water is on.
