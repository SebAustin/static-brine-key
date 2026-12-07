# 18: Settings and accessibility

**What to build:** Players can tune the game to themselves: remap keys, set volumes for music, Broadcasts, effects and Rosa, pick a graphics quality, and have the game pause when the tab is hidden.

**Blocked by:** 07 Heat and police, 15 The Undertow live

**Status:** done

- [x] All input actions can be remapped for keyboard and gamepad, and the mapping persists
- [x] Four volume sliders persist
- [x] Graphics quality presets change rendering cost noticeably
- [x] The game pauses when the tab is hidden
- [x] Settings are reachable from the title screen and the pause menu, fully usable by keyboard

## Notes

- **Bindings** (`src/input/bindings.ts`):
  - Eight actions: accelerate, brake, steer left, steer right, handbrake, interact, map and pause.
  - Each action has two keyboard slots and one gamepad control (a button, or one direction of a stick).
  - A key does one thing: taking it for a new action frees it from the old one. Gamepad controls swap, so a pad-only player can't lose Pause by remapping.
  - Escape always pauses and always backs out of a menu, so it can't be assigned. Tab (it moves through the menus) and Ctrl, Alt and Cmd (kept for browser shortcuts) can't be assigned either.
  - Stored bindings are checked action by action; a broken one falls back to its default.
  - The keyboard and the gamepad read the bindings live, so a remap works at once.
  - A gamepad without the standard layout is ignored until the player remaps it; from then on it is read through their bindings.
- **Volumes** (`src/audio/mixer.ts`):
  - Music and effects (the station sting) go through the radio's gains. Voice lines play on their speaker's channel: Rosa on hers, Dex and the news on the Broadcasts channel.
  - The browser voice's volume follows the same channels.
  - Sliders are squared into gains, so the audible change spreads across the slider.
  - A change reaches a line mid-sentence.
- **Graphics quality** (`src/render/quality.ts`):
  - Low: 0.75× pixels, no antialiasing, a 160 m car draw distance, closer fog, a shorter far plane, and no façade props.
  - Medium (the default): up to 1.5× pixels, 260 m.
  - High: up to 2× pixels, 360 m.
  - Everything but antialiasing applies at once; antialiasing applies from the next Night.
  - An e2e test measures it in the Motel Strip: Low draws under 80% of High's calls, at a lower pixel ratio.
- **Pause:**
  - Escape, the pause key (P), or Start on a gamepad pause the Night. A hidden tab pauses it too, with "Paused while you were away".
  - The simulation stops, so the clock, Heat and Jobs freeze, and paused time is never simulated.
  - The radio's audio clock is suspended, and the line being spoken is cut, so it can't overlap the next one.
  - Held keys are released.
  - The menu offers Resume, Settings, and Quit to title, which needs two presses.
- **Settings screen** (`src/ui/settings-screen.ts`):
  - Sound sliders with a percentage readout, the graphics presets as a radio group, and the controls table.
  - To remap, press a slot, then the key or button. Escape cancels, and Delete or Backspace clears the slot.
  - A gamepad remap waits for the press that opened it to be released, then takes the next one (it gives up after 8 s).
  - Focus is held inside the dialog. Escape closes it and gives focus back to the button that opened it.
  - Every change is saved at once.
- **Fix found by the tests:** the Escape that skips the intro starts Night 1 during the same key press, and the new pause listener saw it and paused the Night before its first frame. The Night now ignores key presses from before it started.
- **Tests:**
  - Unit: bindings (swaps, reserved keys, labels, safe reading), gamepad remaps (a non-standard pad, analogue triggers, a digital button with no value, picking up the first control held), settings round-trip and per-field fallback, the mixer, and the quality presets.
  - E2E (`e2e/settings.spec.ts`):
    - Settings from the title using only the keyboard: slider, focus trap, remap, Escape returning focus, persisting across a reload.
    - A remapped key driving the game while the old one does nothing.
    - Escape pausing and resuming, with the clock frozen while paused.
    - A hidden tab pausing the Night.
    - The quality cost comparison.
- **Review fixes:**
  - **Ctrl and Alt can't be bound.** Before, they could be, but they never fired and they released every held key.
  - **A paused voice says nothing.** Queued lines were reaching the browser's speech during a pause.
  - **Odd gamepads don't drive by themselves.** A non-standard pad is ignored until remapped, and remapping measures sticks from where they rest. Before, a trigger resting at -1 made the remap time out.
  - **Changes survive when the browser won't store them.** The settings screen and the title switches work from the settings held in memory. Before, in private mode a second change undid the first.
  - **Remapping is steadier.** Clicking a second slot mid-remap now shows its prompt and gives the slot an accurate label while it waits.
  - **Audio:** the browser voice uses the same volume curve as the rest. Audio started while paused stays held. Failed suspends and resumes are handled.
  - **The map button is read every frame,** so a press is never seen twice.
  - **Sharper on Retina:** Medium renders up to 1.5×. 1.25× had cost Retina screens sharpness.
- **Known gaps:**
  - The settings screen is driven by keyboard or mouse; menus can't yet be navigated with a gamepad (in-game pause and the map work from it).
  - Broadcasts and Music on/off remain on the title screen and apply from the next Night.
  - Subtitles of lines queued before a pause keep timing out while paused, silently, so a short run of Rosa's primer can pass unheard.
  - A slider change doesn't reach a line already being spoken by the browser's own voice (only Web Audio lines adjust mid-sentence).
