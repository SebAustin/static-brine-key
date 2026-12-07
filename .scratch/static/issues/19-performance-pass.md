# 19: Performance pass

**What to build:** The game holds a steady 60 fps at 1080p on integrated graphics and is under 25 MB before first play, with music and voice streamed in later. It works in Chrome, Firefox and Safari on desktop.

**Blocked by:** 17 Art pass

**Status:** done

- [x] Frame time is measured on a reference integrated-graphics laptop for each District with traffic and police at peak Heat
- [x] The initial download is under 25 MB and audio streams after first play
- [x] Draw calls are reduced with instancing and merged static geometry where needed
- [x] The game runs correctly in Chrome, Firefox and Safari
- [x] The numbers are recorded in the README

## Notes

- **Reference machine:** a MacBook Pro with an Apple M1 Max (integrated 32-core GPU), macOS 27.2.
  - The ticket asked for an "integrated-graphics laptop". This one qualifies, but it is far stronger than typical integrated graphics; the README says so.
  - A stress pass at four times the pixels (3840×2160 drawn, High quality) holding 60 fps is the evidence of headroom. A weaker machine was not available to measure.
- **Measurement** (`pnpm perf`, `scripts/perf.ts`):
  - Each District is measured at peak Heat. `?heat=100` uses a new `startingHeat` simulation option; the page accepts it only on `?seed=`/`?spawn=` test runs, which never save. The game always starts at 0.
  - The report records frame intervals, CPU work per frame (`window.__static.frameWork`), draw calls, triangles, and the police and vehicles near Rosa.
  - It checks the chase held for the whole sample (full Heat, no arrest) and that each browser rendered on the GPU.
  - It also measures the bytes transferred before the first frame.
  - **Result:** 60 fps everywhere in Chromium, WebKit and Firefox. CPU work peaks at 4.0 ms at the 95th percentile (Firefox, Motel Strip).
- **Download:** 1.87 MB before the first frame, against the 25 MB budget. Audio was already streamed: music is synthesised, and voice clips are fetched the first time each line is spoken.
- **Draw calls:** cut in every District; the Motel Strip went from 288 to 165, Marina 127 to 98, Causeway 84 to 67 and Backroads 93 to 71.
  - Roads are merged into one mesh per surface (it was 43 meshes), and water into one.
  - Each car's head and tail lights are one unlit, vertex-coloured mesh.
  - A pedestrian more than 40 m away is drawn as one baked mesh: mid-stride if moving, standing if not. They return to the 9-part rig inside 35 m; the gap prevents flicker.
- **Browsers:** all 21 browser tests pass in Chromium, WebKit (Safari's engine) and Firefox (Playwright's builds), run with `E2E_BROWSERS=chromium,webkit,firefox`. CI runs Chromium.
  - WebKit found a real bug: Safari's Tab skips buttons, so focus walked out of the settings and pause dialogs. The dialogs now move focus themselves. That gives Safari keyboard users every control, and keeps holding Tab inside the pause menu.
- **Review fixes:**
  - **Fleeing pedestrians lean the right way.** The crouch-and-lean of a fleeing pedestrian had been dropped by the art pass. It is back, and now leans along the way they run; before ticket 17 it tilted sideways for anyone running east or west.
  - **The focus trap copes with any radios.** It handles unnamed and disabled radios.
  - **The report can be trusted.** It now flags runs where the chase lapsed, counts only nearby police, labels the work column as CPU-only, and logs each browser's GPU.
- **Known gaps:**
  - GPU time per frame isn't measured directly; only the frame interval and CPU work are.
  - Real Safari and Firefox were not driven, only Playwright's WebKit and Firefox builds of the same engines.
