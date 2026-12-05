import { NIGHT_SECONDS, TICK_SECONDS } from './constants';
import type { Incident } from './incident';
import type { PlayerInput } from './input';
import type { Spawn, WorldLayout } from './layout';
import { RAPIER } from './physics';
import { randomInRange, seedRng } from './rng';
import { createVehicleBody, driveVehicle, readVehicle, type VehicleBody, type VehicleState } from './vehicle';
import { VEHICLE_SPECS } from './vehicle-spec';

/**
 * The gameplay state of a Night. Immutable: each tick produces a new WorldState.
 * Physics lives beside it in a PhysicsScene, the one mutable object in the core.
 */
export interface WorldState {
  readonly tick: number;
  readonly night: number;
  readonly rngState: number;
  readonly vehicle: VehicleState;
  /** Smoothed steering carried between ticks. */
  readonly steer: number;
  /** Incidents produced since the facade last drained them. */
  readonly pendingIncidents: readonly Incident[];
}

/**
 * Rapier's world is inherently mutable. It is owned by the simulation facade, stepped only
 * inside stepWorld, and copied into the immutable WorldState after every tick (ADR-0005).
 */
export interface PhysicsScene {
  readonly world: RAPIER.World;
  readonly car: VehicleBody;
}

const SPAWN_RADIUS = 20;
const GRAVITY = { x: 0, y: -9.81, z: 0 };

function seededSpawn(rngState: number): { spawn: Spawn; rngState: number } {
  const x = randomInRange(rngState, -SPAWN_RADIUS, SPAWN_RADIUS);
  const z = randomInRange(x.state, -SPAWN_RADIUS, SPAWN_RADIUS);
  const heading = randomInRange(z.state, -Math.PI, Math.PI);
  return { spawn: { position: { x: x.value, z: z.value }, heading: heading.value }, rngState: heading.state };
}

function buildScene(layout: WorldLayout, spawn: Spawn): PhysicsScene {
  const world = new RAPIER.World(GRAVITY);
  world.timestep = TICK_SECONDS;

  const g = layout.groundHalfSize;
  world.createCollider(RAPIER.ColliderDesc.cuboid(g, 0.5, g).setTranslation(0, -0.5, 0).setFriction(0.9));

  layout.obstacles.forEach(({ centre, halfExtents, yaw }) => {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
        .setTranslation(centre.x, centre.y, centre.z)
        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
        .setFriction(0.4),
    );
  });

  return { world, car: createVehicleBody(world, VEHICLE_SPECS.hatchback, spawn) };
}

export function createWorld(
  seed: number,
  night: number,
  layout: WorldLayout,
  spawnOverride?: Spawn,
): { state: WorldState; scene: PhysicsScene } {
  const seeded = seededSpawn(seedRng(seed));
  const scene = buildScene(layout, spawnOverride ?? seeded.spawn);
  return {
    scene,
    state: {
      tick: 0,
      night,
      rngState: seeded.rngState,
      vehicle: readVehicle(scene.car, 0),
      steer: 0,
      pendingIncidents: [],
    },
  };
}

/** Advance one fixed tick. Deterministic: the same state, scene and input give the same result. */
export function stepWorld(state: WorldState, scene: PhysicsScene, input: PlayerInput): WorldState {
  // Rapier's vehicle controller must be updated before the world steps. On the first tick its
  // query pipeline is still empty, so the wheels see no ground: the spawn drop (createVehicleBody)
  // is what lets the car settle onto its suspension.
  const steer = driveVehicle(scene.car, input, state.steer, TICK_SECONDS);
  scene.world.step();
  return { ...state, tick: state.tick + 1, steer, vehicle: readVehicle(scene.car, steer) };
}

export function elapsedSeconds(state: WorldState): number {
  return state.tick * TICK_SECONDS;
}

/** 0 at dusk, 1 at dawn. */
export function nightProgress(state: WorldState): number {
  return Math.min(1, elapsedSeconds(state) / NIGHT_SECONDS);
}
