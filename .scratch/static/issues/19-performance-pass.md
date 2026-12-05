# 19: Performance pass

**What to build:** The game holds a steady 60 fps at 1080p on integrated graphics and is under 25 MB before first play, with music and voice streamed in later. It works in Chrome, Firefox and Safari on desktop.

**Blocked by:** 17 Art pass

**Status:** ready-for-agent

- [ ] Frame time is measured on a reference integrated-graphics laptop for each District with traffic and police at peak Heat
- [ ] The initial download is under 25 MB and audio streams after first play
- [ ] Draw calls are reduced with instancing and merged static geometry where needed
- [ ] The game runs correctly in Chrome, Firefox and Safari
- [ ] The numbers are recorded in the README
