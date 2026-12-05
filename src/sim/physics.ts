import RAPIER from '@dimforge/rapier3d-deterministic-compat';

/**
 * Rapier's deterministic build: identical inputs give bit-identical results on every
 * platform, which seeded bot runs and replays rely on (ADR-0005).
 */
export { RAPIER };

let loaded = false;

/** Load the physics engine (WebAssembly). Call once before creating any simulation. */
export async function initPhysics(): Promise<void> {
  if (loaded) return;
  await RAPIER.init();
  loaded = true;
}

export function assertPhysicsLoaded(): void {
  if (!loaded) throw new Error('Physics is not loaded: call `await initSimulation()` before createSimulation().');
}
