# 23: Weather

**What to build:** Every Night has Weather (see the glossary): clear, haze, or a squall that passes through for part of the Night. The simulation chooses it from the seed, so the same seed gives the same sky and a Broadcast can mention it. The player sees haze thicken the air and halo the lights, and a squall bring rain, wet reflective roads and wind. Weather does not change handling, police or Witnesses.

**Blocked by:** 21 Grounded lighting and palette, 22 Ambient sound bed

**Status:** ready-for-agent

- [ ] The simulation fixes each Night's Weather from the seed, including when a squall starts and ends; the same seed replays the same Weather
- [ ] Weather is in the Night's facts given to Broadcasts, and the Dawn News fallback text can mention it
- [ ] Haze changes fog and light halos; a squall adds rain, wet roads that reflect lights, and wind and rain in the ambient sound
- [ ] Vehicle grip, police sight and Witness sight are unchanged by Weather, and a test proves it (same inputs, different Weather, same outcome)
- [ ] A URL switch forces a Weather for tests and screenshots
- [ ] Rain is drawn on medium and high; the low preset shows wet roads and fog only

## Notes

- Making a squall slippery or shortening Witness sight was considered and deferred: it would rebalance every Job. This ticket leaves room for it.
