import { NIGHT_SECONDS, TICK_SECONDS } from './constants';
import type { Incident } from './incident';
import type { PlayerInput } from './input';
import { districtAt, type District, type Spawn, type WorldLayout } from './layout';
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
  /** The District the Protagonist is in, or null off the island (e.g. on a test ground). */
  readonly district: District | null;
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
  readonly layout: WorldLayout;
}

const GRAVITY = { x: 0, y: -9.81, z: 0 };
const ORIGIN_SPAWN: Spawn = { position: { x: 0, z: 0 }, heading: 0 };

/** Pick the Night's starting point from the layout's spawn points, by seed. */
function seededSpawn(layout: WorldLayout, rngState: number): { spawn: Spawn; rngState: number } {
  const roll = randomInRange(rngState, 0, layout.spawnPoints.length);
  const spawn = layout.spawnPoints[Math.floor(roll.value)] ?? ORIGIN_SPAWN;
  return { spawn, rngState: roll.state };
}

function buildScene(layout: WorldLayout, spawn: Spawn): PhysicsScene {
  const world = new RAPIER.World(GRAVITY);
  world.timestep = TICK_SECONDS;

  const { halfX, halfZ } = layout.bounds;
  world.createCollider(RAPIER.ColliderDesc.cuboid(halfX, 0.5, halfZ).setTranslation(0, -0.5, 0).setFriction(0.9));

  layout.obstacles.forEach(({ centre, halfExtents, yaw }) => {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
        .setTranslation(centre.x, centre.y, centre.z)
        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
        .setFriction(0.4),
    );
  });

  return { world, layout, car: createVehicleBody(world, VEHICLE_SPECS.hatchback, spawn) };
}

export function createWorld(
  seed: number,
  night: number,
  layout: WorldLayout,
  spawnOverride?: Spawn,
): { state: WorldState; scene: PhysicsScene } {
  const seeded = seededSpawn(layout, seedRng(seed));
  const scene = buildScene(layout, spawnOverride ?? seeded.spawn);
  const vehicle = readVehicle(scene.car, 0);
  return {
    scene,
    state: {
      tick: 0,
      night,
      rngState: seeded.rngState,
      vehicle,
      district: districtAt(layout, vehicle.position.x, vehicle.position.z),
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
  const vehicle = readVehicle(scene.car, steer);
  return {
    ...state,
    tick: state.tick + 1,
    steer,
    vehicle,
    district: districtAt(scene.layout, vehicle.position.x, vehicle.position.z),
  };
}

export function elapsedSeconds(state: WorldState): number {
  return state.tick * TICK_SECONDS;
}

/** 0 at dusk, 1 at dawn. */
export function nightProgress(state: WorldState): number {
  return Math.min(1, elapsedSeconds(state) / NIGHT_SECONDS);
}
