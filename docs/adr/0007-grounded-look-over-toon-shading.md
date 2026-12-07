# A grounded look instead of toon shading

Static was toon-shaded with a neon palette through ticket 17. It now uses physically based materials, sun and moon shadows, tone mapping and a sky gradient, with a palette taken from a real Gulf Coast town at night (sodium orange, fluorescent green-white, weathered pastel, grey-brown water); saturated neon is kept for signs and The Undertow. Shapes stay low-poly and code-built.

We chose this over retuning the toon colours, which would not have read as "better graphics", and over photorealism, which cannot hold 60 fps in a browser or be built by one person. The cost is real: every material changes, shadows and post-processing are limited to the medium and high presets, and the low preset must stay near its old cost because CI renders on a software GPU. Don't restore toon shading, or push toward detailed textures and models, without revisiting this.

Brine Key is modelled on Galveston, Texas, but keeps its name and never names a state: no landmark, business or person is copied from the real place or from any other game.
