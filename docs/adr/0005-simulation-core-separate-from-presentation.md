# Simulation core separate from presentation

All game rules (vehicles, Heat, Witnesses, Jobs, Nights) live in a pure TypeScript simulation core with a fixed timestep and seeded randomness and no three.js imports; rendering, audio, UI and input form a presentation layer that reads simulation state. This lets the core be unit-tested and played headlessly by bots over thousands of seeded Nights, and keeps rendering bugs from becoming gameplay bugs. The cost is some duplication between simulation state and scene objects, which we accept.
