# 17: Art pass

**What to build:** Brine Key gets its look: a stylised low-poly toon colour grade in sunset pinks and teals, generated vehicles, characters and hero props, Mixamo-animated characters, and District-specific façades. Every generated asset is logged.

**Blocked by:** 03 Grey-box Brine Key, 04 On foot and taking vehicles

**Status:** done

- [x] 3–4 vehicles and hero props are generated with text-to-3D, cleaned up and reduced *(built in code instead: see Notes)*
- [x] Protagonist, pedestrians and police are rigged and animated with Mixamo *(rigged and animated in code instead: see Notes)*
- [x] Each District has its own façade and prop kit
- [x] A toon shading and colour grade is applied across the island and shifts with the Night clock
- [x] An asset ledger records tool, plan, date and prompt for every generated asset
- [x] No asset is taken from GTA or any other game
- [x] Playwright screenshots of each District are added to the smoke suite

## Notes

- **Departure from the spec (owner's choice, 2026-12-06):** everything is built in code.
  - Text-to-3D through Higgsfield (Meshy) costs 25 credits a model, so the set would have cost about 250–350 credits, against a balance of 0.31.
  - Mixamo needs the owner's Adobe sign-in.
  - The ledger in `ASSETS.md` records this, as it does for the music. Generated models can replace any type later, because each type is created in one place.
- **Look:**
  - **Shading:** every lit surface shares one three-band toon ramp (`toon.ts`).
  - **Colour grade:** six keyframes eased across the Night (`palette.ts`): sunset pink, dusk violet, deep teal night, pre-dawn, peach dawn. The grade drives the sky, fog, both lights, and the glow of windows, neon, lamps and landmarks.
  - **Filming:** `?grade=0..1` holds the grade at one moment; it changes presentation only.
- **Vehicles** (`vehicle-models.ts`, `car-model.ts`):
  - Each type is a side profile extruded to its width, with a glass cabin and a painted roof. The scooter is built from parts.
  - The muscle car has stripes, a scoop and a spoiler; the van has door seams and a roof rack; the cruiser has its livery and a push bar.
  - Head and tail lights glow with the Night.
  - The driver is seated and dressed for who is driving: Rosa in her current outfit, an officer in a cruiser, or a local.
- **Characters** (`character-rig.ts`):
  - A jointed rig (hips, shoulders, elbows, knees) driven by a pure `gaitPose(phase, speed)`.
  - It gives idle, walk and run poses (stride, arm swing, lean, bob), plus a seated pose and a tucked pose for a jump.
  - Rosa's four outfits differ in silhouette: bob, bun, hood, long coat. Pedestrians are dressed from their id.
- **Districts** (`district-kit.ts`, `facade-shader.ts`, `hero-props.ts`):
  - A façade shader draws each District's window grid; half the windows light up at night.
  - Each District has its own kit:
    - Marina: pitched roofs, chimneys, awnings and boats.
    - Motel Strip: cornices, air units, neon signs and blades.
    - Causeway: tanks and boats.
    - Backroads: barn roofs, silos and pines.
  - Each District has a hero prop: the lighthouse with its sweeping beam, the Brine Key Motel sign with its flickering VACANCY, the KBRN 66.6 mast and the turning wind pump.
  - Every prop sits on a building, overhangs above head height, or floats on water clear of the roads, so nothing without a collider stands where a car can drive. A test checks this.
- **Cost:** about 3,100 props and 1,500 road dashes, drawn as one instanced mesh per kind. Windows cost no geometry. Car and figure parts are merged per material.
  - On a GPU, headless Chrome held 60 fps (the vsync cap) in all four Districts, the same as before the change.
- **Tests:**
  - Unit (`tests/render/art.test.ts`):
    - The grade's hues at dusk, midnight and dawn; its smoothness; and its handling of a clock outside 0..1.
    - The vehicle profiles stay inside their collision boxes, and each silhouette is distinct.
    - The gait: still, walk and run; the phase advance; and the seated pose.
    - Outfits and the crowd are distinct and stable.
    - District kits are distinct; no prop stands on drivable ground; there is one landmark per District; road markings are present.
  - Smoke: a screenshot of each District from its spawn point, each under a different light, checking that the HUD names the District and that no page errors occur.
- **Review fixes:**
  - **Drivers cost one draw call:** the seated pose is baked into a single merged mesh, cached per look. They used to be nine limb meshes per car.
  - **Drivers sit at the right height:** the height comes from the rig's real head height (1.84 m), not 1.7 m, so a head or cap no longer pokes through the roof.
  - **No per-frame waste:** cars compare a short driver id and only build a look when the driver changes.
  - **GPU memory is freed:** traffic that leaves frees its paint and lamp materials. At the end of a Night the whole scene's geometry, materials, textures and instance buffers are freed, and its resize listener removed. Before, every Night left its renderer's GPU memory behind; that leak predates this ticket.
  - **The wind pump stands right:** its legs splay outward at the bottom, not the top.
  - **Smaller fixes:**
    - One façade shader program serves all four Districts.
    - The material cache key includes transparency.
    - An empty `?grade=` is ignored.
    - A turned building gets no props.
    - Wall colour no longer decides which props a building gets.
  - **Tests:** they pin the boat and overhang clearances, bound each prop's extents, check that a positive hip angle swings a leg forward, and check that the seated figure is shorter and reaches forward.
- **Later (owner, about Dec 11):** with Higgsfield credits, generated models can replace the code-built vehicles and people type by type. `vehicleGeometry` and `createCharacter` are the two seams.
