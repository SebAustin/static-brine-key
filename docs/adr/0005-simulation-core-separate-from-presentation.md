# Simulation core separate from presentation

All game rules (vehicles, Heat, Witnesses, Jobs, Nights) live in a pure TypeScript simulation core with a fixed timestep and seeded randomness and no three.js imports; rendering, audio, UI and input form a presentation layer that reads simulation state. This lets the core be unit-tested and played headlessly by bots over thousands of seeded Nights, and keeps rendering bugs from becoming gameplay bugs. The cost is some duplication between simulation state and scene objects, which we accept.

## Consequences

- Determinism is guaranteed within one JavaScript engine, not across engines: `Math.sin`/`Math.cos` are not bit-identical between V8, JavaScriptCore and SpiderMonkey. Bot runs and seeded replays are therefore compared on a single engine (Node/V8 in CI). If cross-browser replays are ever needed, switch the core to a deterministic trig implementation.
- Physics uses Rapier's *deterministic* build (`@dimforge/rapier3d-deterministic-compat`). Its world is the single mutable object in the core: owned by the simulation facade, stepped only inside a tick, freed when the Night ends, and copied into immutable state after every tick. Callers never see it.
- Seeds are reduced to 32 bits, so seeds that are equal modulo 2^32 produce the same Night.
