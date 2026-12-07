# 23: Weather

**What to build:** Every Night has Weather (see the glossary): clear, haze, or a squall that passes through for part of the Night. The simulation chooses it from the seed, so the same seed gives the same sky and a Broadcast can mention it. The player sees haze thicken the air and halo the lights, and a squall bring rain, wet reflective roads and wind. Weather does not change handling, police or Witnesses.

**Blocked by:** 21 Grounded lighting and palette, 22 Ambient sound bed

**Status:** done

- [x] The simulation fixes each Night's Weather from the seed, including when a squall starts and ends; the same seed replays the same Weather
- [x] Weather is in the Night's facts given to Broadcasts, and the Dawn News fallback text can mention it
- [x] Haze changes fog and light halos; a squall adds rain, wet roads that reflect lights, and wind and rain in the ambient sound
- [x] Vehicle grip, police sight and Witness sight are unchanged by Weather, and a test proves it (same inputs, different Weather, same outcome)
- [x] A URL switch forces a Weather for tests and screenshots
- [x] Rain is drawn on medium and high; the low preset shows wet roads and fog only

## Notes

- Making a squall slippery or shortening Witness sight was considered and deferred: it would rebalance every Job. This ticket leaves room for it.

### What was built

- **In the simulation** (`src/sim/weather.ts`): each Night's Weather is drawn from the seed and the Night's number with a generator of its own, so it takes nothing from the Night's other randomness. About 45% of Nights are clear, 30% hazy and 25% see a squall, which starts after dusk, lasts 15% to 30% of the Night and ends before dawn. The snapshot carries the Weather and how hard it is raining.
- **In Broadcasts:** the request carries the Weather as a checked word (clear, haze or squall), never free text. The live prompts may mention it and are told never to invent weather. The pre-written Dawn News gains a line after a squall or a hazy Night. Dex is told what is overhead at that moment, so he never mentions rain before it arrives.
- **On screen:** haze brings the fog in, flattens the sky, hides the stars and gives every lamp a halo; at night the thick air glows a dull sodium brown. A squall adds falling rain, darker and far glossier roads, and brighter pools under the lamps. Roads stay wet for a while after the rain stops.
- **In the ambient sound:** rain and more wind in a squall; the insects go quiet and the gulls shelter.
- **For tests and filming:** `?weather=clear|haze|squall`. A chosen squall rains all Night.

### Proof that Weather changes nothing else

- A unit test plays the same 600 inputs on the real island under each Weather and compares the whole snapshot (vehicles, police, pedestrians, Reports): identical.
- The bot campaigns (50 Nights) held every invariant.

### Measured

Motel Strip at peak Heat, 1920x1080, Chromium on the reference machine: 60 fps in clear weather and in a squall on Low, Medium and High. CPU work per frame is unchanged by a squall (2.0 ms on Medium, 1.6 ms on Low).

### Found in review

- A lamp's halo could grow to fill the screen when driving right under it in haze. Capped at 170 pixels.
- The halos were not freed between Nights. Fixed.
- A squall arriving redrew the sky reflection about seven times in under a minute. Now at most four.
- The pre-written Dawn News sat exactly at its longest allowed length on a busy Night with weather. The weather line now takes one of the story's places, and a test covers the busiest case.

### Known gaps

- **The weather lines of the pre-written Dawn News have no recorded voice clip.** They are spoken by live speech when it is available and otherwise appear as subtitles only. Recording them needs the voice keys.
- Wet roads do not mirror the lamps or the buildings: they are glossier and carry the sky, the moon and Rosa's headlights, and the lamp pools are simply brighter.
- Rain does not splash, run down the windscreen or bead on the car.
- Halos differ slightly between graphics cards, which cap point sizes differently.
- The look was judged from screenshots of a squall and of haze at night and dusk, not from a full Night with a squall arriving and passing.
- Nobody has listened to the rain.
