import { NIGHT_SECONDS, TICK_SECONDS } from './constants';
import type { Incident } from './incident';
import type { PlayerInput } from './input';
import { interact, interactionOffer, type InteractionOffer } from './interaction';
import { districtAt, type District, type ParkingSpot, type Spawn, type WorldLayout } from './layout';
import { headingOf } from './math';
import { RAPIER } from './physics';
import { footPosition, walk, type FootBody, type ProtagonistState } from './protagonist';
import { randomInRange, seedRng } from './rng';
import {
  accumulateDamage,
  createVehicleBody,
  driveVehicle,
  parkVehicle,
  readVehicle,
  type VehicleBody,
  type VehicleState,
} from './vehicle';
import { VEHICLE_COLOURS, VEHICLE_SPECS, VEHICLE_TYPES, type VehicleColour, type VehicleType } from './vehicle-spec';

/**
 * The gameplay state of a Night. Immutable: each tick produces a new WorldState.
 * Physics lives beside it in a PhysicsScene, the one mutable object in the core.
 */
export interface WorldState {
  readonly tick: number;
  readonly night: number;
  readonly rngState: number;
  readonly protagonist: ProtagonistState;
  readonly vehicles: readonly VehicleState[];
  /** The District the Protagonist is in, or null off the island (e.g. on a test ground). */
  readonly district: District | null;
  /** What interact would do now. */
  readonly interaction: InteractionOffer;
  /** Interact is edge-triggered: a press counts once however long it is held. */
  readonly interactHeld: boolean;
  /** Incidents produced since the facade last drained them. */
  readonly pendingIncidents: readonly Incident[];
}

/**
 * Rapier's world is inherently mutable. It is owned by the simulation facade, stepped only
 * inside stepWorld, and copied into the immutable WorldState after every tick (ADR-0005).
 */
export interface PhysicsScene {
  readonly world: RAPIER.World;
  readonly layout: WorldLayout;
  readonly vehicles: readonly VehicleBody[];
  /** The Protagonist's walking body, present only while she is on foot. */
  foot: FootBody | null;
}

export interface StartingVehicle {
  readonly type: VehicleType;
  readonly colour: VehicleColour;
}

const GRAVITY = { x: 0, y: -9.81, z: 0 };
/**
 * Vehicles spawn slightly above ride height and drop onto their suspension. Impacts during this
 * settling time are not crashes. It also gives the physics query pipeline (empty before the first
 * step) time to fill, so the exit-spot check sees real obstacles.
 */
const SETTLE_TICKS = 45;
const ORIGIN_SPAWN: Spawn = { position: { x: 0, z: 0 }, heading: 0 };
const OWN_CAR: StartingVehicle = { type: 'hatchback', colour: 'teal' };
/** Civilian paint: anything but Rosa's teal, so her own car stays recognisable. */
const CIVILIAN_COLOURS = VEHICLE_COLOURS.filter((c) => c !== 'teal');

function pick<T>(items: readonly T[], rngState: number): { value: T; rngState: number } {
  const roll = randomInRange(rngState, 0, items.length);
  const value = items[Math.min(items.length - 1, Math.floor(roll.value))];
  if (value === undefined) throw new Error('cannot pick from an empty list');
  return { value, rngState: roll.state };
}

/** Choose type and colour for every parking spot that does not fix them, by seed. */
function dressParkingSpots(spots: readonly ParkingSpot[], rngState: number): { cars: StartingVehicle[]; rngState: number } {
  let state = rngState;
  const cars = spots.map((spot) => {
    const type = pick(VEHICLE_TYPES, state);
    const colour = pick(CIVILIAN_COLOURS, type.rngState);
    state = colour.rngState;
    return { type: spot.type ?? type.value, colour: spot.colour ?? colour.value };
  });
  return { cars, rngState: state };
}

function buildWorld(layout: WorldLayout): RAPIER.World {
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
  return world;
}

export function createWorld(
  seed: number,
  night: number,
  layout: WorldLayout,
  spawnOverride?: Spawn,
  startingVehicle: StartingVehicle = OWN_CAR,
): { state: WorldState; scene: PhysicsScene } {
  const spawnRoll = pick(layout.spawnPoints.length > 0 ? layout.spawnPoints : [ORIGIN_SPAWN], seedRng(seed));
  const parked = dressParkingSpots(layout.parkingSpots, spawnRoll.rngState);
  const world = buildWorld(layout);

  const placements = [
    { spawn: spawnOverride ?? spawnRoll.value, car: startingVehicle, owner: 'protagonist' as const },
    ...layout.parkingSpots.map((spot, i) => ({ spawn: spot.spawn, car: parked.cars[i]!, owner: 'civilian' as const })),
  ];
  // Vehicle ids are their index in both `scene.vehicles` and `state.vehicles`; lookups rely on it.
  const bodies = placements.map(({ spawn, car }, id) => createVehicleBody(world, id, VEHICLE_SPECS[car.type], spawn));
  const vehicles = placements.map(({ car, owner }, id) =>
    readVehicle(bodies[id]!, { id, type: car.type, colour: car.colour, owner, taken: false, damage: 0, steer: 0 }),
  );
  const own = vehicles[0]!;
  const protagonist: ProtagonistState = {
    mode: 'driving',
    vehicleId: own.id,
    position: own.position,
    heading: headingOf(own.rotation),
  };

  return {
    scene: { world, layout, vehicles: bodies, foot: null },
    state: {
      tick: 0,
      night,
      rngState: parked.rngState,
      protagonist,
      vehicles,
      district: districtAt(layout, own.position.x, own.position.z),
      interaction: null,
      interactHeld: false,
      pendingIncidents: [],
    },
  };
}

/** Advance one fixed tick. Deterministic: the same state, scene and input give the same result. */
export function stepWorld(state: WorldState, scene: PhysicsScene, input: PlayerInput): WorldState {
  const pressed = input.interact && !state.interactHeld && state.tick >= SETTLE_TICKS;
  const acted = pressed
    ? interact(scene.world, scene.layout, state.tick, state.protagonist, state.vehicles, scene.foot)
    : { protagonist: state.protagonist, vehicles: state.vehicles, foot: scene.foot, incidents: [] };
  scene.foot = acted.foot;
  const { protagonist } = acted;
  const drivenId = protagonist.mode === 'driving' ? protagonist.vehicleId : -1;

  // Controls first: Rapier's vehicle controllers must be updated before the world steps. On the
  // first tick the query pipeline is still empty, so the wheels see no ground; the spawn drop in
  // createVehicleBody is what lets cars settle onto their suspension.
  const steers = acted.vehicles.map((v) => {
    const body = scene.vehicles[v.id]!;
    return v.id === drivenId
      ? driveVehicle(body, input, v.steer, v.damage, TICK_SECONDS)
      : parkVehicle(body, v.steer, TICK_SECONDS);
  });
  const walked =
    protagonist.mode === 'on-foot' && scene.foot
      ? walk(scene.foot, input, protagonist.heading, protagonist.verticalSpeed, TICK_SECONDS)
      : null;

  scene.world.step();

  const settling = state.tick < SETTLE_TICKS;
  const vehicles = acted.vehicles.map((v, i): VehicleState => {
    const body = scene.vehicles[v.id]!;
    // A sleeping vehicle has not moved: keep its (already immutable) state rather than rebuild it.
    if (body.body.isSleeping() && v.id !== drivenId && v === state.vehicles[i]) return v;
    const after = readVehicle(body, { ...v, steer: steers[i] ?? v.steer });
    const damage = settling ? v.damage : accumulateDamage(v.damage, v.velocity, after.velocity, body.spec);
    return { ...after, damage, stalled: damage >= 1 };
  });

  const nextProtagonist: ProtagonistState =
    protagonist.mode === 'driving'
      ? {
          ...protagonist,
          position: vehicles[protagonist.vehicleId]!.position,
          heading: headingOf(vehicles[protagonist.vehicleId]!.rotation),
        }
      : {
          ...protagonist,
          position: scene.foot ? footPosition(scene.foot) : protagonist.position,
          heading: walked?.heading ?? protagonist.heading,
          verticalSpeed: walked?.verticalSpeed ?? 0,
        };

  return {
    ...state,
    tick: state.tick + 1,
    protagonist: nextProtagonist,
    vehicles,
    district: districtAt(scene.layout, nextProtagonist.position.x, nextProtagonist.position.z),
    interaction: interactionOffer(nextProtagonist, vehicles),
    interactHeld: input.interact,
    pendingIncidents: [...state.pendingIncidents, ...acted.incidents],
  };
}

export function elapsedSeconds(state: WorldState): number {
  return state.tick * TICK_SECONDS;
}

/** 0 at dusk, 1 at dawn. */
export function nightProgress(state: WorldState): number {
  return Math.min(1, elapsedSeconds(state) / NIGHT_SECONDS);
}
