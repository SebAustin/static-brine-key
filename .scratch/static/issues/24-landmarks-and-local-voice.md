# 24: Landmarks and local voice

**What to build:** Each District gains its Landmark (see the glossary) and the voices sound like they live here. The Motel Strip gets a pleasure pier with a lit wheel, the Marina gets shrimp docks and ice houses, the Causeway looks out on refinery flares across the bay, and the Backroads get stilt houses and bait shops. Dex Marlow and the Dawn News mention the humidity, the seawall, the pier and invented local businesses.

**Blocked by:** 21 Grounded lighting and palette

**Status:** done

- [x] Each District's Landmark is visible from its main road at night and recognisable in silhouette
- [x] Landmarks change no road, spawn point or Job site, and the bot campaign results are unchanged
- [x] Shop signs and motels carry invented names; no real brand, business, person or state is named
- [x] The live Broadcast prompts and the fallback text carry the setting; Broadcasts still state only what the Incidents record
- [x] The recorded voice lines are untouched
- [x] Draw calls stay within the performance ticket's numbers for each District, or the README records the new ones (recorded: about nine more per District)

## Notes

- Stretch: ship 21 to 23 first. They shipped, so this was built.

### What was built

- **Pelican Pier** (Motel Strip): a 150 m pier off the south shore with an entrance arch, an arcade and a 42 m wheel that turns, ringed with coloured bulbs.
- **The shrimp docks** (Marina): a dock into the harbour with three shrimp boats, booms raised and nets drying, and the Tidewater Ice house at its head.
- **The refinery** (Causeway): across the bay to the north, with storage tanks, towers strung with work lights and three flare stacks whose flames never hold still.
- **The stilt houses** (Backroads): five houses on stilts in a marsh pond, joined by plank walkways, one of them Muddy's Bait.
- **Local voice** (`src/broadcast/setting.ts`): one list of invented local details per District. Both live prompts are given it and told to use no others; the pre-written Dawn News and Dex's pre-written segments add the detail for the District the Incident happened in.

### How the rules were kept

- Every Landmark stands on water or beyond the island's edge, where nothing drives or walks. A test checks each footprint against every road, building and service. The simulation is untouched, so bot results cannot change.
- Signs carry invented names only (Pelican Pier, Tidewater Ice, Muddy's Bait). A test checks the local colour against a list of real places and oil brands.
- Every pre-written line was generated for all four Districts, twelve Nights, every trigger and every Weather (60,480 segments): all pass the checks a live line must, and the longest is 183 characters against a limit of 200.
- The recorded voice lines are untouched.

### Changed from the plan

- The earlier landmark props stay as well: the lighthouse, the motel sign, the KBRN mast and the wind pump. The glossary's four Landmarks are the new ones.
- Landmark lights are drawn unlit and through the fog, so they show from far off; they do not light anything around them.

### Measured

60 fps in every District at peak Heat in Chromium, WebKit and Firefox. Draw calls on Medium: Marina 141, Motel Strip 253, Causeway 127, Backroads 130 (131, 244, 126 and 119 before).

### Found in review

- The wheel's legs were built upside down (spreading at the top) and its axle ran sideways. Fixed: the legs now meet at the hub.
- The shrimp boats' hulls cut into the dock, and the ice house hung over the water with nothing under it. Fixed: the boats lie clear of the deck and the ice house has stilts.
- A busy Night in one District repeated the same local phrase in every news line. Each kind of Incident now gets a different one.

### Known gaps

- On Low quality the camera sees 520 m, so the refinery and the far end of the pier are cut off from the middle of the island.
- The wheel's gondolas turn with the wheel instead of hanging level.
- Nobody can walk onto the pier or the docks: they are scenery.
- The live model's use of the local details was not exercised (the test suite runs with AI off); only the prompt text and the pre-written lines were checked.
- Each Landmark was judged from one or two screenshots, not from driving around it.
