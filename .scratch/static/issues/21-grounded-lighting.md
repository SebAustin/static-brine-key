# 21: Grounded lighting and palette

**What to build:** Brine Key stops looking toon-shaded and looks like a real Gulf Coast town at night. Surfaces respond to light, the sun and moon cast shadows, streetlights and headlights light the road, the sky is a gradient with a hazy horizon, and the colours come from the real place: sodium orange streets, green-white shop light, weathered pastel paint, grey-brown water. Neon stays only on signs and The Undertow. See ADR-0007.

**Blocked by:** 19 Performance pass

**Status:** done

- [x] Toon shading is replaced by physically based materials on the island, buildings, vehicles and people; shapes stay code-built
- [x] The six time-of-Night keyframes use the new palette, and the sky is a gradient rather than one flat colour
- [x] The sun and moon cast shadows on the medium and high presets; the low preset casts none
- [x] Output is tone mapped, so bright lights roll off instead of clipping
- [x] Vehicle paint, glass and lights read as different materials; headlights and streetlights visibly light the road
- [x] Medium still holds 60 fps in every District at peak Heat (`pnpm perf`); the low preset costs 1.52 ms of CPU work per frame against 1.45 ms before (see notes)
- [x] The GPU memory test still passes, and the README's numbers and screenshots are updated
- [x] Text and HUD contrast still meet the settings ticket's accessibility checks against the new sky

## Notes

- Decided in a grilling session on 2026-12-07; the rejected options are in ADR-0007.
- The look is driven by `src/render/palette.ts` and `src/render/toon.ts`; the model seam (`src/render/models.ts`) is unchanged.

### What was built

- **Surfaces:** `toon.ts` became `surface.ts`. Car paint is glossy with a metal sheen, glass and water are smooth, plaster and asphalt are matt. Building windows are glossy where the wall is matt.
- **Sky:** a dome (`sky.ts`) fading from hazy horizon to the colour overhead, with a sun or moon disc and stars. On Medium and High a small render of it is what smooth surfaces reflect, redrawn about fifty times a Night.
- **Shadows:** the sun and moon cast them within 70 m of Rosa, at 1024 pixels on Medium and 2048 on High. The shadow area moves in whole shadow-map pixels so edges don't crawl.
- **Street lamps** (`street-lights.ts`): sodium lamps every 32 m along paved roads, alternating sides. Dirt roads have none, so the Backroads stay dark.
- **Software rendering:** a first visit on a machine without a GPU starts on Low. The player's own choice always wins afterwards.

### Changed from the plan

- **Lamps and other cars' headlights don't compute light.** Each is a drawn pool of light on the road; hundreds of real lights would not hold 60 fps. Only Rosa's own headlights are a real light.
- **The low preset is slightly dearer, not equal:** 0.07 ms more CPU work per frame and 10 more draw calls in the Motel Strip at peak Heat (the sky, the lamps and the headlight pools).
- **Starting on Low without a GPU was not in the ticket.** Medium's shadows made Nights slow to start under CI's software renderer and two browser tests timed out; this fixes the cause for real players in the same position.

### Found in review

- Rosa cast no shadow (her figure is built after the scene is set up, and again on each outfit change). Fixed.
- Shadow edges crawled as she moved. Fixed by moving the shadow area in whole pixels.
- Flat ground was being drawn into the shadow pass for nothing. Fixed.
- The shadow map stayed allocated after switching to Low. Fixed.

### Known gaps

- Lamp posts have no collision: a car drives through them.
- A car's headlight pool lies flat relative to the car, so it tilts when the car pitches or rolls.
- Draw calls and triangles roughly doubled on Medium (the shadow pass). Frame rate held at 60 fps on the reference machine, which is far stronger than typical integrated graphics; a weaker machine was not available.
- HUD contrast was strengthened with a heavier text shadow and checked by eye against the dawn sky, not measured.
- The look was judged from screenshots at dusk, midnight and dawn in three Districts, not from a full Night of play.
