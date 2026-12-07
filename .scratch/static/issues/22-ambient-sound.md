# 22: Ambient sound bed

**What to build:** Brine Key can be heard. A bed of ambient sound follows where the Protagonist is and what she is doing: surf along the seawall, wind on the Causeway, a hum of distant traffic in town, insects in the Backroads, and it is muffled inside a vehicle. It sits under the music and the voices and has its own volume setting.

**Blocked by:** 18 Settings and accessibility

**Status:** ready-for-agent

- [ ] Surf, wind and traffic hum are synthesised in the browser, like the music
- [ ] Gulls, cicadas and a distant ship horn are short generated loops, fetched after first play; the credit estimate is shown to the user before anything is generated, and each file is entered in the asset ledger
- [ ] The mix changes by District and by distance to the water, and cross-fades without clicks
- [ ] Sound is muffled while driving and clear on foot
- [ ] Ambient sound has its own volume slider, obeys pause and the tab being hidden, and can be switched off by URL for tests (as music can)
- [ ] The initial download stays under the performance ticket's budget

## Notes

- What plays where is a pure function of District, position and whether she is driving, so it can be unit tested without audio.
