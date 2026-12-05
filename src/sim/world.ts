import { NIGHT_SECONDS, TICK_SECONDS } from './constants';
import type { Incident } from './incident';
import type { PlayerInput } from './input';
import { interact, interactionOffer, type InteractionOffer } from './interaction';
import { districtAt, type District, type ParkingSpot, type Spawn, type WorldLayout } from './layout';
import { headingOf } from './math';
import { createPedestrian, edgeForPavement, stepPedestrian, type Pedestrian } from './pedestrians';
import { RAPIER } from './physics';
import {
  DENSITY,
  farFrom,
  hasRoads,
  PEDESTRIAN_RING,
  pedestrianAt,
  rollPedestrianSpawn,
  rollTrafficSpawn,
  TRAFFIC_RING,
  trafficAt,
  type PopulationOptions,
  type TrafficSpawn,
} from './population';
import { footPosition, walk, type FootBody, type ProtagonistState } from './protagonist';
import { randomInRange, seedRng } from './rng';
import { roadGraphFor, type RoadGraph } from './road-graph';
import {
  chooseNextEdge,
  driveTraffic,
  edgeForSpawn,
  isStuck,
  obstacleFor,
  PROGRESS_WINDOW_TICKS,
  speedLimit,
  type TrafficAgent,
} from './traffic';
import {
  accumulateDamage,
  createVehicleBody,
  driveVehicle,
  parkVehicle,
  readVehicle,
  removeVehicleBody,
  type VehicleBody,
  type VehicleRecord,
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
  /** Every vehicle, in id order. Traffic comes and goes; ids are never reused. */
  readonly vehicles: readonly VehicleState[];
  readonly nextVehicleId: number;
  readonly traffic: readonly TrafficAgent[];
  readonly pedestrians: readonly Pedestrian[];
  readonly nextPedestrianId: number;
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
  readonly graph: RoadGraph;
  readonly vehicles: Map<number, VehicleBody>;
  /** Whether traffic and pedestrians spawn automatically around the Protagonist. */
  readonly ambient: boolean;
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
const ON_FOOT_OBSTACLE = { halfWidth: 0.4, halfLength: 0.4 } as const;
/** Stuck or wrecked traffic, and cars she abandoned, are cleared away only out of her sight. */
const CLEAR_AWAY_DISTANCE = 60;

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

/** Add a vehicle to physics and return its first state. */
function addVehicle(scene: PhysicsScene, record: Omit<VehicleRecord, 'steer' | 'damage' | 'spawnedAt'>, spawn: Spawn, tick = 0): VehicleState {
  const body = createVehicleBody(scene.world, record.id, VEHICLE_SPECS[record.type], spawn);
  scene.vehicles.set(record.id, body);
  return readVehicle(body, { ...record, damage: 0, steer: 0, spawnedAt: tick });
}

export interface CreateWorldOptions {
  readonly spawn?: Spawn;
  readonly startingVehicle?: StartingVehicle;
  readonly population?: PopulationOptions;
}

export function createWorld(
  seed: number,
  night: number,
  layout: WorldLayout,
  options: CreateWorldOptions = {},
): { state: WorldState; scene: PhysicsScene } {
  const spawnRoll = pick(layout.spawnPoints.length > 0 ? layout.spawnPoints : [ORIGIN_SPAWN], seedRng(seed));
  const parked = dressParkingSpots(layout.parkingSpots, spawnRoll.rngState);
  let rng = parked.rngState;
  const scene: PhysicsScene = {
    world: buildWorld(layout),
    layout,
    graph: roadGraphFor(layout.roads),
    vehicles: new Map(),
    ambient: options.population?.ambient ?? true,
    foot: null,
  };

  const own = addVehicle(
    scene,
    { id: 0, ...(options.startingVehicle ?? OWN_CAR), owner: 'protagonist', driver: 'protagonist', taken: false },
    options.spawn ?? spawnRoll.value,
  );
  const vehicles: VehicleState[] = [own];
  layout.parkingSpots.forEach((spot, i) => {
    const car = parked.cars[i]!;
    vehicles.push(addVehicle(scene, { id: vehicles.length, ...car, owner: 'civilian', driver: null, taken: false }, spot.spawn));
  });

  const traffic: TrafficAgent[] = [];
  (options.population?.traffic ?? []).forEach((spawn) => {
    const placed = trafficAt(scene.graph, spawn, rng);
    if (!placed) return;
    rng = placed.rngState;
    const id = vehicles.length;
    vehicles.push(addVehicle(scene, { id, type: placed.spawn.type, colour: placed.spawn.colour, owner: 'civilian', driver: 'traffic', taken: false }, spawn));
    traffic.push({ vehicleId: id, ...placed.spawn.agent });
  });
  const pedestrians = (options.population?.pedestrians ?? [])
    .map((at, id) => pedestrianAt(scene.graph, id, at))
    .filter((p): p is Pedestrian => p !== null);

  const protagonist: ProtagonistState = {
    mode: 'driving',
    vehicleId: own.id,
    position: own.position,
    heading: headingOf(own.rotation),
  };

  return {
    scene,
    state: {
      tick: 0,
      night,
      rngState: rng,
      protagonist,
      vehicles,
      nextVehicleId: vehicles.length,
      traffic,
      pedestrians,
      nextPedestrianId: pedestrians.length,
      district: districtAt(layout, own.position.x, own.position.z),
      interaction: null,
      interactHeld: false,
      pendingIncidents: [],
    },
  };
}

/** Run the AI drivers: an input for each traffic car, and their updated route state. */
function driveAllTraffic(state: WorldState, scene: PhysicsScene, vehicles: readonly VehicleState[], rngState: number) {
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  // Drivers avoid vehicles, Rosa on foot, and pedestrians. People on the pavement sit well outside
  // a lane, so only someone actually crossing in front of a car makes it stop.
  const obstacles = [
    ...vehicles.map(obstacleFor),
    ...(state.protagonist.mode === 'on-foot'
      ? [{ id: -1, position: state.protagonist.position, speed: 0, ...ON_FOOT_OBSTACLE }]
      : []),
    ...state.pedestrians.map((p) => ({ id: -2 - p.id, position: p.position, speed: 0, ...ON_FOOT_OBSTACLE })),
  ];
  let rng = rngState;
  const inputs = new Map<number, PlayerInput>();
  const agents = state.traffic.map((agent) => {
    const car = byId.get(agent.vehicleId);
    if (!car) return agent;
    const limit = speedLimit(districtAt(scene.layout, car.position.x, car.position.z));
    const result = driveTraffic(agent, car, { graph: scene.graph, tick: state.tick, limit, obstacles, agents: state.traffic, vehicles: byId }, rng);
    rng = result.rngState;
    inputs.set(agent.vehicleId, result.input);
    return result.agent;
  });
  return { inputs, agents, rngState: rng };
}

/** Keep the streets populated around the Protagonist: drop far-off traffic and people, roll new ones. */
function maintainPopulation(state: WorldState, scene: PhysicsScene): WorldState {
  if (!scene.ambient || !hasRoads(scene.layout)) return state;
  const centre = state.protagonist.position;
  const density = state.district ? DENSITY[state.district] : { traffic: 0, pedestrians: 0 };

  const byId = new Map(state.vehicles.map((v) => [v.id, v]));
  const drivenId = state.protagonist.mode === 'driving' ? state.protagonist.vehicleId : -1;
  const outOfSight = (position: { x: number; z: number }) => farFrom(centre, { x: position.x, y: 0, z: position.z }, CLEAR_AWAY_DISTANCE);

  // Watchdog: traffic that has made no progress is put back on its route; if it is out of sight
  // (or wrecked) it is simply cleared away, so one stuck car can never gridlock a junction.
  const rerouted = new Map<number, TrafficAgent>();
  let { rngState } = state;
  const stuckGone = new Set<number>();
  state.traffic.forEach((agent) => {
    const car = byId.get(agent.vehicleId);
    if (!car) return;
    if (car.stalled && outOfSight(car.position)) {
      stuckGone.add(agent.vehicleId);
      return;
    }
    if (!isStuck(agent, car, state.tick)) {
      if (state.tick - agent.checkpoint.tick >= PROGRESS_WINDOW_TICKS) {
        rerouted.set(agent.vehicleId, { ...agent, checkpoint: { x: car.position.x, z: car.position.z, tick: state.tick } });
      }
      return;
    }
    if (outOfSight(car.position)) {
      stuckGone.add(agent.vehicleId);
      return;
    }
    const edge = edgeForSpawn(scene.graph, { position: car.position, heading: headingOf(car.rotation) });
    if (!edge) return;
    const next = chooseNextEdge(scene.graph, edge, rngState);
    rngState = next.rngState;
    rerouted.set(agent.vehicleId, {
      ...agent,
      edgeId: edge.id,
      nextEdgeId: next.edgeId,
      waitingSince: null,
      cleared: false,
      checkpoint: { x: car.position.x, z: car.position.z, tick: state.tick },
    });
  });

  // Cars she took and left behind are cleared once she is far away.
  const abandoned = state.vehicles
    .filter((v) => v.owner === 'civilian' && v.taken && v.driver === null && v.id !== drivenId)
    .filter((v) => farFrom(centre, v.position, TRAFFIC_RING.despawn))
    .map((v) => v.id);

  const gone = new Set([
    ...stuckGone,
    ...abandoned,
    ...state.traffic
      .filter((agent) => {
        const car = byId.get(agent.vehicleId);
        return !car || farFrom(centre, car.position, TRAFFIC_RING.despawn);
      })
      .map((agent) => agent.vehicleId),
  ]);
  gone.forEach((id) => {
    const body = scene.vehicles.get(id);
    if (body) removeVehicleBody(scene.world, body);
    scene.vehicles.delete(id);
  });
  let vehicles = state.vehicles.filter((v) => !gone.has(v.id));
  let traffic = state.traffic.filter((a) => !gone.has(a.vehicleId)).map((a) => rerouted.get(a.vehicleId) ?? a);
  let pedestrians = state.pedestrians.filter((p) => !farFrom(centre, p.position, PEDESTRIAN_RING.despawn));
  let { nextVehicleId, nextPedestrianId } = state;

  if (traffic.length < density.traffic) {
    const roll = rollTrafficSpawn(scene.graph, centre, vehicles.map((v) => v.position), state.tick, rngState);
    rngState = roll.rngState;
    if (roll.spawn) {
      const s: TrafficSpawn = roll.spawn;
      const id = nextVehicleId++;
      vehicles = [
        ...vehicles,
        addVehicle(scene, { id, type: s.type, colour: s.colour, owner: 'civilian', driver: 'traffic', taken: false }, s.spawn, state.tick),
      ];
      traffic = [...traffic, { vehicleId: id, ...s.agent }];
    }
  }
  if (pedestrians.length < density.pedestrians) {
    const roll = rollPedestrianSpawn(scene.graph, nextPedestrianId, centre, rngState);
    rngState = roll.rngState;
    if (roll.pedestrian) {
      nextPedestrianId++;
      pedestrians = [...pedestrians, roll.pedestrian];
    }
  }
  return { ...state, vehicles, traffic, pedestrians, rngState, nextVehicleId, nextPedestrianId };
}

/** Advance one fixed tick. Deterministic: the same state, scene and input give the same result. */
export function stepWorld(state: WorldState, scene: PhysicsScene, input: PlayerInput): WorldState {
  const pressed = input.interact && !state.interactHeld && state.tick >= SETTLE_TICKS;
  const acted = pressed
    ? interact(scene.world, scene.layout, state.tick, state.protagonist, state.vehicles, scene.foot)
    : { protagonist: state.protagonist, vehicles: state.vehicles, foot: scene.foot, incidents: [], ejectedDriver: null };
  scene.foot = acted.foot;
  const { protagonist } = acted;
  const drivenId = protagonist.mode === 'driving' ? protagonist.vehicleId : -1;

  // A carjacked traffic driver stops being traffic and bolts on foot.
  let rng = state.rngState;
  let traffic = state.traffic;
  let pedestrians = state.pedestrians;
  let nextPedestrianId = state.nextPedestrianId;
  if (acted.ejectedDriver) {
    const { vehicleId, at } = acted.ejectedDriver;
    traffic = traffic.filter((a) => a.vehicleId !== vehicleId);
    const edge = edgeForPavement(scene.graph, at.x, at.z);
    if (edge) {
      const dx = at.x - protagonist.position.x;
      const dz = at.z - protagonist.position.z;
      const d = Math.sqrt(dx * dx + dz * dz) || 1;
      const runner = createPedestrian(nextPedestrianId++, { x: at.x, y: 0, z: at.z }, edge, 1.4);
      pedestrians = [...pedestrians, { ...runner, fleeTicks: 150, fleeDirection: { x: dx / d, z: dz / d } }];
    }
  }

  const driven = driveAllTraffic({ ...state, traffic, protagonist }, scene, acted.vehicles, rng);
  rng = driven.rngState;
  traffic = driven.agents;

  // Controls first: Rapier's vehicle controllers must be updated before the world steps. On the
  // first tick the query pipeline is still empty, so the wheels see no ground; the spawn drop in
  // createVehicleBody is what lets cars settle onto their suspension.
  const steers = acted.vehicles.map((v) => {
    const body = scene.vehicles.get(v.id)!;
    if (v.id === drivenId) return driveVehicle(body, input, v.steer, v.damage, TICK_SECONDS);
    const ai = driven.inputs.get(v.id);
    return ai ? driveVehicle(body, ai, v.steer, v.damage, TICK_SECONDS) : parkVehicle(body, v.steer, TICK_SECONDS);
  });
  const walked =
    protagonist.mode === 'on-foot' && scene.foot
      ? walk(scene.foot, input, protagonist.heading, protagonist.verticalSpeed, TICK_SECONDS)
      : null;

  scene.world.step();

  const vehicles = acted.vehicles.map((v, i): VehicleState => {
    const settling = state.tick < v.spawnedAt + SETTLE_TICKS;
    const body = scene.vehicles.get(v.id)!;
    // A sleeping vehicle has not moved: keep its (already immutable) state rather than rebuild it.
    if (body.body.isSleeping() && v.id !== drivenId && v === state.vehicles[i]) return v;
    const after = readVehicle(body, { ...v, steer: steers[i] ?? v.steer });
    const damage = settling ? v.damage : accumulateDamage(v.damage, v.velocity, after.velocity, body.spec);
    return { ...after, damage, stalled: damage >= 1 };
  });

  const walkers = pedestrians.map((p) => {
    const stepped = stepPedestrian(p, scene.graph, vehicles, TICK_SECONDS, rng);
    rng = stepped.rngState;
    return stepped.pedestrian;
  });

  const drivenNow = vehicles.find((v) => v.id === drivenId);
  const nextProtagonist: ProtagonistState =
    protagonist.mode === 'driving' && drivenNow
      ? { ...protagonist, position: drivenNow.position, heading: headingOf(drivenNow.rotation) }
      : protagonist.mode === 'on-foot'
        ? {
            ...protagonist,
            position: scene.foot ? footPosition(scene.foot) : protagonist.position,
            heading: walked?.heading ?? protagonist.heading,
            verticalSpeed: walked?.verticalSpeed ?? 0,
          }
        : protagonist;

  const stepped: WorldState = {
    ...state,
    tick: state.tick + 1,
    rngState: rng,
    protagonist: nextProtagonist,
    vehicles,
    traffic,
    pedestrians: walkers,
    nextPedestrianId,
    district: districtAt(scene.layout, nextProtagonist.position.x, nextProtagonist.position.z),
    interactHeld: input.interact,
    pendingIncidents: [...state.pendingIncidents, ...acted.incidents],
  };
  const populated = maintainPopulation(stepped, scene);
  return { ...populated, interaction: interactionOffer(populated.protagonist, populated.vehicles) };
}

export function elapsedSeconds(state: WorldState): number {
  return state.tick * TICK_SECONDS;
}

/** 0 at dusk, 1 at dawn. */
export function nightProgress(state: WorldState): number {
  return Math.min(1, elapsedSeconds(state) / NIGHT_SECONDS);
}
