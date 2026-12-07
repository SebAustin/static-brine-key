import { NIGHT_SECONDS, TICK_SECONDS } from './constants';
import type { Incident, RamIncident } from './incident';
import type { PlayerInput } from './input';
import { interact, interactionOffer, type InteractionOffer } from './interaction';
import { serviceAt, serviceOffer, useService, watchedByPolice } from './services';
import { activeReports } from './heat';
import {
  acceptJob,
  ALARM_HEAT,
  createJobs,
  offerAt,
  pendingTarget,
  TAIL_IN_VIEW,
  TAIL_SET_OFF,
  tailRoute,
  tailWaiting,
  updateJobs,
  withJobVehicle,
  withTailSetOff,
  type JobKind,
  type JobSite,
  type JobState,
} from './jobs';
import { distancesTo, policeCanSee } from './police';
import { districtAt, drivableRoads, type District, type ParkingSpot, type Spawn, type WorldLayout } from './layout';
import { headingOf } from './math';
import { createPedestrian, edgeForPavement, stepPedestrian, type Pedestrian } from './pedestrians';
import { RAPIER } from './physics';
import {
  DENSITY,
  farFrom,
  hasRoads,
  PEDESTRIAN_RING,
  pedestrianAt,
  POLICE_RING,
  rollPedestrianSpawn,
  rollTrafficSpawn,
  TRAFFIC_RING,
  trafficAt,
  type PopulationOptions,
  type TrafficSpawn,
} from './population';
import { footPosition, walk, type FootBody, type ProtagonistState } from './protagonist';
import { witness, type Onlooker, type Report, type WitnessableIncident } from './witnesses';
import { heatLevel, MAX_HEAT } from './heat';
import { addHeat, NEVER as LAW_NEVER, policeInputs, policeWanted, raiseAlarm, updateLaw, type LawState, type RouteCache } from './law';
import { SLOT_COUNT, type PoliceAgent } from './police';
import { randomInRange, seedRng } from './rng';
import { lanePoint, roadGraphFor, type RoadEdge, type RoadGraph } from './road-graph';
import {
  chooseNextEdge,
  driveTraffic,
  edgeForSpawn,
  isStuck,
  obstacleFor,
  PROGRESS_MIN_DISTANCE,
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
import { VEHICLE_COLOURS, VEHICLE_SPECS, VEHICLE_TYPES, type VehicleColour, type VehicleSpec, type VehicleType } from './vehicle-spec';
import type { Upgrades } from './save';

/**
 * The gameplay state of a Night. Immutable: each tick produces a new WorldState.
 * Physics lives beside it in a PhysicsScene, the one mutable object in the core.
 */
export interface WorldState {
  readonly tick: number;
  readonly night: number;
  /** How long this Night lasts, dusk to dawn (shortened only for bot runs). */
  readonly nightSeconds: number;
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
  /** Every Report filed by a Witness this Night, oldest first. */
  readonly reports: readonly Report[];
  readonly nextReportId: number;
  /** Tick of the last crime someone saw, for the on-screen "seen" flag. */
  readonly lastWitnessedTick: number;
  /** Recent rams, so one crash counts once (vehicle id → tick). */
  readonly recentRams: readonly { readonly victimId: number; readonly tick: number }[];
  /** Heat, the police, her money and her arrest status. */
  readonly law: LawState;
  /** Jobs on offer, the one she is on, and how the last one went. */
  readonly jobs: JobState;
  /** How the Night has gone so far, for the dawn summary. */
  readonly stats: NightStats;
}

/** How a Night went: shown on the summary at dawn. */
export interface NightStats {
  readonly startMoney: number;
  readonly peakHeat: number;
  readonly jobsCompleted: number;
  readonly jobsFailed: number;
  readonly arrests: number;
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
  /** Shortest-path tables for Tail cars, by destination edge: computed once per Job. */
  readonly tailRoutes: Map<number, Float64Array>;
  /** Whether traffic and pedestrians spawn automatically around the Protagonist. */
  readonly ambient: boolean;
  /** The Protagonist's walking body, present only while she is on foot. */
  foot: FootBody | null;
  /** Road distances to where police are searching, cached between ticks. */
  readonly route: { current: RouteCache | null };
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
const NEVER = -1_000_000;
/** How long the "seen" flag stays up after a crime is witnessed. */
export const SEEN_FLAG_TICKS = 3 * 60;
/** A jolt to her car this big (m/s in one tick), on contact with a vehicle she was driving at, is a ram. */
const RAM_JOLT = 2.5;
/** She must have been closing on the victim at least this fast (m/s). */
const RAM_APPROACH = 3;
/** One ram per pair of vehicles in this window: a scrape is one crime, not one per tick. */
const RAM_COOLDOWN_TICKS = 5 * 60;
const PEDESTRIAN_EYE = 1.6;
/** The Night keeps this many of its most recent Reports. */
const MAX_REPORTS = 300;
/** Mixed into the seed for the Jobs' own random stream. */
const JOB_STREAM = 0x5bd1e995;
const DRIVER_EYE = 1.2;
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
function addVehicle(
  scene: PhysicsScene,
  record: Omit<VehicleRecord, 'steer' | 'damage' | 'spawnedAt'>,
  spawn: Spawn,
  tick = 0,
  spec: VehicleSpec = VEHICLE_SPECS[record.type],
): VehicleState {
  const body = createVehicleBody(scene.world, record.id, spec, spawn);
  scene.vehicles.set(record.id, body);
  return readVehicle(body, { ...record, damage: 0, steer: 0, spawnedAt: tick });
}

export interface CreateWorldOptions {
  readonly money?: number;
  readonly spawn?: Spawn;
  readonly startingVehicle?: StartingVehicle;
  readonly population?: PopulationOptions;
  /** Fixed Job sites instead of seeded ones. Mainly for tests. */
  readonly jobs?: readonly JobSite[];
  /** Job types open tonight (default: all). */
  readonly jobKinds?: readonly JobKind[];
  /** Upgrades bought for her own car. */
  readonly upgrades?: Upgrades;
  /** Night length in seconds (default NIGHT_SECONDS). Bot runs shorten it. */
  readonly nightSeconds?: number;
  /**
   * Start with this much Heat (0..MAX_HEAT), alerted at her start point as if an alarm had just
   * gone off. For frame-rate measurements and filming at peak Heat; the game always starts at 0.
   */
  readonly startingHeat?: number;
}

export function createWorld(
  seed: number,
  night: number,
  layout: WorldLayout,
  options: CreateWorldOptions = {},
): { state: WorldState; scene: PhysicsScene } {
  if (options.nightSeconds !== undefined && !(options.nightSeconds > 0 && Number.isFinite(options.nightSeconds))) {
    throw new Error(`Invalid nightSeconds: ${String(options.nightSeconds)}`);
  }
  const spawnRoll = pick(layout.spawnPoints.length > 0 ? layout.spawnPoints : [ORIGIN_SPAWN], seedRng(seed));
  const parked = dressParkingSpots(layout.parkingSpots, spawnRoll.rngState);
  let rng = parked.rngState;
  const scene: PhysicsScene = {
    world: buildWorld(layout),
    layout,
    graph: roadGraphFor(drivableRoads(layout)),
    vehicles: new Map(),
    ambient: options.population?.ambient ?? true,
    foot: null,
    route: { current: null },
    tailRoutes: new Map(),
  };

  const startingHeat = Math.min(MAX_HEAT, Math.max(0, Number.isFinite(options.startingHeat) ? options.startingHeat! : 0));
  const ownRecord = options.startingVehicle ?? OWN_CAR;
  const own = addVehicle(
    scene,
    { id: 0, ...ownRecord, owner: 'protagonist', driver: 'protagonist', taken: false },
    options.spawn ?? spawnRoll.value,
    0,
    upgradedSpec(VEHICLE_SPECS[ownRecord.type], options.upgrades),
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
  const police: PoliceAgent[] = [];
  (options.population?.police ?? []).forEach((spawn, i) => {
    const placed = trafficAt(scene.graph, spawn, rng);
    if (!placed) return;
    rng = placed.rngState;
    const id = vehicles.length;
    vehicles.push(addVehicle(scene, { id, type: 'cruiser', colour: 'black', owner: 'police', driver: 'police', taken: false }, spawn));
    police.push({ vehicleId: id, mode: 'patrol', lane: { vehicleId: id, ...placed.spawn.agent }, slot: i % SLOT_COUNT, direct: false });
  });
  const pedestrians = (options.population?.pedestrians ?? [])
    .map((at, id) => pedestrianAt(scene.graph, id, at))
    .filter((p): p is Pedestrian => p !== null);

  // Jobs get their own stream (see JobState.rngState), split off the seed.
  const jobs = createJobs(scene.graph, layout, options.jobs, (seedRng(seed) ^ JOB_STREAM) >>> 0, options.jobKinds);

  const protagonist: ProtagonistState = {
    mode: 'driving',
    vehicleId: own.id,
    position: own.position,
    heading: headingOf(own.rotation),
    outfit: 'pink-jacket',
  };

  return {
    scene,
    state: {
      tick: 0,
      night,
      nightSeconds: options.nightSeconds ?? NIGHT_SECONDS,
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
      reports: [],
      nextReportId: 0,
      lastWitnessedTick: NEVER,
      recentRams: [],
      law: {
        police,
        heat: startingHeat,
        lastAlertTick: startingHeat > 0 ? 0 : LAW_NEVER,
        lastSightingTick: LAW_NEVER,
        lastMatchTick: LAW_NEVER,
        lastKnown: startingHeat > 0 ? { x: own.position.x, z: own.position.z } : null,
        settledAt: LAW_NEVER,
        boxedTicks: 0,
        graceUntil: 0,
        dismissed: [],
        money: options.money ?? 0,
      },
      jobs,
      stats: { startMoney: options.money ?? 0, peakHeat: 0, jobsCompleted: 0, jobsFailed: 0, arrests: 0 },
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
    // A Tail's car keeps to its route; everyone else turns at random.
    const tail = state.jobs.active?.offer.kind === 'tail' && state.jobs.active.vehicleId === agent.vehicleId;
    const base = { graph: scene.graph, tick: state.tick, limit, obstacles, agents: state.traffic, vehicles: byId };
    const result = driveTraffic(agent, car, tail ? { ...base, routeNext: (edge) => tailNext(scene, state.jobs, edge) } : base, rng);
    rng = result.rngState;
    inputs.set(agent.vehicleId, result.input);
    return result.agent;
  });
  return { inputs, agents, rngState: rng };
}

/** Her own car with the upgrades she has bought: a tuned engine, a reinforced frame. */
export function upgradedSpec(spec: VehicleSpec, upgrades: Upgrades | undefined): VehicleSpec {
  return {
    ...spec,
    ...(upgrades?.engine ? { engineForce: spec.engineForce * 1.2, topSpeed: spec.topSpeed * 1.1 } : {}),
    ...(upgrades?.armour ? { durability: spec.durability * 1.6 } : {}),
  };
}

/** A police unit that covers less than PROGRESS_MIN_DISTANCE in this long, out of her sight, is stood down. */
const POLICE_STUCK_TICKS = 30 * 60;

/** She must be this far from a Tail's car when it sets off. */
const TAIL_START_CLEARANCE = 25;
/** Approaching faster than this from in front, she holds the Tail's car back (it would drive into her). */
const TAIL_SET_OFF_SPEED = 6;

/** The destination edge of the active Tail: the edge whose lane runs through its drop-off point. */
function tailDestination(graph: RoadGraph, jobs: JobState): RoadEdge | null {
  const offer = jobs.active?.offer;
  if (offer?.kind !== 'tail') return null;
  let best: { edge: RoadEdge; d: number } | null = null;
  graph.edges.forEach((edge) => {
    const along = Math.max(0, Math.min(edge.length, (offer.dropOff.x - edge.start.x) * edge.dir.x + (offer.dropOff.z - edge.start.z) * edge.dir.z));
    const p = lanePoint(edge, along);
    const d = (p.x - offer.dropOff.x) ** 2 + (p.z - offer.dropOff.z) ** 2;
    if (!best || d < best.d) best = { edge, d };
  });
  return best === null ? null : (best as { edge: RoadEdge }).edge;
}

/** The way on from an edge for the active Tail's car. */
function tailNext(scene: PhysicsScene, jobs: JobState, edge: RoadEdge): number | null {
  const destination = tailDestination(scene.graph, jobs);
  if (!destination) return null;
  let dist = scene.tailRoutes.get(destination.id);
  if (!dist) {
    dist = distancesTo(scene.graph, destination.from);
    scene.tailRoutes.set(destination.id, dist);
  }
  return tailRoute(scene.graph, destination, dist, edge);
}

/** How far she is from the active Tail's car, and whether its driver can see her clearly. */
function tailSight(scene: PhysicsScene, jobs: JobState, vehicles: readonly VehicleState[], protagonist: ProtagonistState) {
  const active = jobs.active;
  if (active?.offer.kind !== 'tail' || active.vehicleId === null) return null;
  const car = vehicles.find((v) => v.id === active.vehicleId);
  if (!car) return null;
  const distance = Math.sqrt((car.position.x - protagonist.position.x) ** 2 + (car.position.z - protagonist.position.z) ** 2);
  return { distance, inView: distance < TAIL_IN_VIEW && policeCanSee(scene.world, car, protagonist.position) };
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
  const tailId = state.jobs.active?.offer.kind === 'tail' ? state.jobs.active.vehicleId : null;
  state.traffic.forEach((agent) => {
    const car = byId.get(agent.vehicleId);
    if (!car) return;
    const onTail = agent.vehicleId === tailId;
    // A Tail's car is never cleared for being stuck out of her sight: she follows from well beyond it.
    if (car.stalled && outOfSight(car.position) && !onTail) {
      stuckGone.add(agent.vehicleId);
      return;
    }
    if (!isStuck(agent, car, state.tick)) {
      if (state.tick - agent.checkpoint.tick >= PROGRESS_WINDOW_TICKS) {
        rerouted.set(agent.vehicleId, { ...agent, checkpoint: { x: car.position.x, z: car.position.z, tick: state.tick } });
      }
      return;
    }
    if (outOfSight(car.position) && !onTail) {
      stuckGone.add(agent.vehicleId);
      return;
    }
    const edge = edgeForSpawn(scene.graph, { position: car.position, heading: headingOf(car.rotation) });
    if (!edge) return;
    // A Tail's car is put back on its own route, not sent off at random.
    const next = onTail ? { edgeId: tailNext(scene, state.jobs, edge), rngState } : chooseNextEdge(scene.graph, edge, rngState);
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
    // The Getaway crew waits in theirs: it stays while the Job runs.
    .filter((v) => v.owner === 'civilian' && v.taken && v.driver === null && v.id !== drivenId && v.id !== state.jobs.active?.vehicleId)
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
  // The car the current Job hangs on (a Tail's target far ahead, say) is never cleared away.
  if (state.jobs.active?.vehicleId != null) gone.delete(state.jobs.active.vehicleId);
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
  // Police: enough units for the Heat level, spawned out of sight; extras leave once out of sight.
  // Watchdog (found by bot runs): a unit wedged out of her sight would otherwise hold its post for
  // ever, leaving a chase that can never end. Progress is tracked like traffic; a unit that has gone
  // nowhere for POLICE_STUCK_TICKS while out of sight is stood down, and a fresh one dispatched.
  const stuckUnits = new Set<number>();
  let police = state.law.police
    .filter((p) => vehicles.some((v) => v.id === p.vehicleId))
    .map((p) => {
      const car = vehicles.find((v) => v.id === p.vehicleId)!;
      const { checkpoint } = p.lane;
      const moved = (car.position.x - checkpoint.x) ** 2 + (car.position.z - checkpoint.z) ** 2 > PROGRESS_MIN_DISTANCE ** 2;
      if (moved) return { ...p, lane: { ...p.lane, checkpoint: { x: car.position.x, z: car.position.z, tick: state.tick } } };
      if (state.tick - checkpoint.tick >= POLICE_STUCK_TICKS && outOfSight(car.position)) stuckUnits.add(p.vehicleId);
      return p;
    });
  const wanted = policeWanted(heatLevel(state.law.heat));
  const leaving = new Set(
    police
      .filter((p, i) => {
        const car = vehicles.find((v) => v.id === p.vehicleId)!;
        const far = farFrom(centre, car.position, POLICE_RING.despawn);
        const surplus = i >= wanted && p.mode !== 'pursue' && farFrom(centre, car.position, POLICE_RING.quietDespawn);
        return far || surplus || stuckUnits.has(p.vehicleId);
      })
      .map((p) => p.vehicleId),
  );
  leaving.forEach((id) => {
    const body = scene.vehicles.get(id);
    if (body) removeVehicleBody(scene.world, body);
    scene.vehicles.delete(id);
  });
  vehicles = vehicles.filter((v) => !leaving.has(v.id));
  police = police.filter((p) => !leaving.has(p.vehicleId));
  if (police.length < wanted) {
    const roll = rollTrafficSpawn(scene.graph, centre, vehicles.map((v) => v.position), state.tick, rngState, POLICE_RING);
    rngState = roll.rngState;
    if (roll.spawn) {
      const id = nextVehicleId++;
      vehicles = [
        ...vehicles,
        addVehicle(scene, { id, type: 'cruiser', colour: 'black', owner: 'police', driver: 'police', taken: false }, roll.spawn.spawn, state.tick),
      ];
      const slot = [0, 1, 2, 3].find((s) => !police.some((p) => p.slot === s)) ?? police.length % SLOT_COUNT;
      police = [
        ...police,
        { vehicleId: id, mode: state.law.heat > 0 ? 'search' : 'patrol', lane: { vehicleId: id, ...roll.spawn.agent }, slot, direct: false },
      ];
    }
  }

  return { ...state, vehicles, traffic, pedestrians, rngState, nextVehicleId, nextPedestrianId, law: { ...state.law, police } };
}

/** Advance one fixed tick. Deterministic: the same state, scene and input give the same result. */
export function stepWorld(state: WorldState, scene: PhysicsScene, input: PlayerInput): WorldState {
  const pressed = input.interact && !state.interactHeld && state.tick >= SETTLE_TICKS;
  // At a respray bay or wardrobe stash that will serve her, interact uses the service. A refused
  // service falls through, so she can still get out of the car.
  const offered = state.interaction;
  const service = (offered?.kind === 'respray' || offered?.kind === 'change-clothes') && offered.available ? offered : null;
  const accepting = pressed && offered?.kind === 'accept-job' ? offered : null;
  const took = accepting
    ? acceptJob(state.jobs, accepting.jobId, { tick: state.tick, layout: scene.layout, protagonist: state.protagonist, vehicles: state.vehicles })
    : { jobs: state.jobs, incidents: [] };
  // A Snatch's marked car is parked at its kerb, or a Tail's car at the start of its route, once the
  // spot is clear of other cars and of her. A Tail's car then waits until she comes near.
  let nextVehicleId = state.nextVehicleId;
  let vehiclesNow = state.vehicles;
  let traffic = state.traffic;
  let accepted = took;
  const waiting = pendingTarget(took.jobs);
  const near = (p: { x: number; z: number }, q: { x: number; z: number }, r: number) => (p.x - q.x) ** 2 + (p.z - q.z) ** 2 < r * r;
  const herClearance = waiting?.kind === 'tail' ? TAIL_START_CLEARANCE : 4;
  if (waiting && !near(state.protagonist.position, waiting.target.position, herClearance) && !vehiclesNow.some((v) => near(v.position, waiting.target.position, 6))) {
    const { position, heading, type, colour } = waiting.target;
    const id = nextVehicleId++;
    const car = addVehicle(scene, { id, type, colour, owner: 'civilian', driver: null, taken: false }, { position, heading }, state.tick);
    vehiclesNow = [...vehiclesNow, car];
    accepted = { ...took, jobs: withJobVehicle(took.jobs, id) };
  }
  // The Tail's car moves off once she is near: it becomes traffic that keeps to its route.
  const parkedTail = tailWaiting(accepted.jobs);
  const tailCar = parkedTail === null ? undefined : vehiclesNow.find((v) => v.id === parkedTail);
  const edge = tailCar ? edgeForSpawn(scene.graph, { position: tailCar.position, heading: headingOf(tailCar.rotation) }) : null;
  // It moves off once she is near, but never into her: she must be behind it or going slowly.
  const behind =
    tailCar !== undefined &&
    (state.protagonist.position.x - tailCar.position.x) * Math.sin(headingOf(tailCar.rotation)) +
      (state.protagonist.position.z - tailCar.position.z) * Math.cos(headingOf(tailCar.rotation)) <
      0;
  const herSpeed = state.vehicles.find((v) => state.protagonist.mode === 'driving' && v.id === state.protagonist.vehicleId)?.speed ?? 0;
  if (tailCar && edge && near(state.protagonist.position, tailCar.position, TAIL_SET_OFF) && (behind || Math.abs(herSpeed) < TAIL_SET_OFF_SPEED)) {
    vehiclesNow = vehiclesNow.map((v) => (v.id === tailCar.id ? { ...v, driver: 'traffic' as const } : v));
    traffic = [
      ...traffic,
      {
        vehicleId: tailCar.id,
        edgeId: edge.id,
        nextEdgeId: tailNext(scene, accepted.jobs, edge),
        waitingSince: null,
        cleared: false,
        checkpoint: { x: tailCar.position.x, z: tailCar.position.z, tick: state.tick },
      },
    ];
    accepted = { ...accepted, jobs: withTailSetOff(accepted.jobs) };
  }
  // Services and interact see this tick's vehicles: a Job car placed above must not be lost.
  const served =
    pressed && service
      ? useService(service, state.protagonist, vehiclesNow, state.law.money, activeReports(state.reports, state.tick, state.law.settledAt), state.rngState)
      : null;
  const still = { protagonist: state.protagonist, vehicles: vehiclesNow, foot: scene.foot, incidents: [], ejectedDriver: null };
  const acted = served
    ? { ...still, protagonist: served.protagonist, vehicles: served.vehicles }
    : accepting
      ? still
      : pressed
        ? interact(scene.world, scene.layout, state.tick, state.protagonist, vehiclesNow, scene.foot)
        : still;
  const money = served?.money ?? state.law.money;
  scene.foot = acted.foot;
  const { protagonist } = acted;
  const drivenId = protagonist.mode === 'driving' ? protagonist.vehicleId : -1;

  // A carjacked traffic driver stops being traffic and bolts on foot.
  let rng = served?.rngState ?? state.rngState;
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

  const driven = driveAllTraffic({ ...state, traffic, protagonist, jobs: accepted.jobs }, scene, acted.vehicles, rng);
  rng = driven.rngState;
  traffic = driven.agents;
  const lawContext = (vehiclesNow: readonly VehicleState[], who: ProtagonistState) => ({
    world: scene.world,
    graph: scene.graph,
    layout: scene.layout,
    tick: state.tick,
    protagonist: who,
    vehicles: vehiclesNow,
    traffic,
    route: scene.route,
  });
  const patrol = policeInputs(state.law, lawContext(acted.vehicles, protagonist), rng);
  rng = patrol.rngState;
  patrol.inputs.forEach((value, key) => driven.inputs.set(key, value));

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

  let walkers = pedestrians.map((p) => {
    const stepped = stepPedestrian(p, scene.graph, vehicles, TICK_SECONDS, rng);
    rng = stepped.rngState;
    return stepped.pedestrian;
  });

  // Crimes this tick, and who saw them. Pedestrian Witnesses run from the scene.
  const crimes: WitnessableIncident[] = [
    ...(acted.incidents as WitnessableIncident[]),
    ...detectRams(state, scene, acted.vehicles, vehicles, drivenId),
  ];
  const policeSaw: number[] = [];
  let reports = state.reports;
  let nextReportId = state.nextReportId;
  let lastWitnessedTick = state.lastWitnessedTick;
  const witnessedCrimes = crimes.map((crime) => {
    const seen = witness(
      scene.world,
      crime,
      protagonist.mode === 'on-foot' || crime.kind === 'vehicle-taken',
      onlookers(walkers, vehicles),
      nightProgress(state),
      nextReportId,
      rng,
    );
    rng = seen.rngState;
    nextReportId += seen.reports.length;
    // Keep the most recent Reports only: older ones are long stale and the list must stay bounded.
    reports = [...reports, ...seen.reports].slice(-MAX_REPORTS);
    if (seen.reports.length > 0) lastWitnessedTick = state.tick;
    policeSaw.push(seen.witnesses.filter((w) => w.kind === 'police').length);
    const runners = new Set(seen.witnesses.filter((w) => w.kind === 'pedestrian').map((w) => w.id));
    walkers = walkers.map((p) => {
      if (!runners.has(p.id)) return p;
      const dx = p.position.x - crime.position.x;
      const dz = p.position.z - crime.position.z;
      const d = Math.sqrt(dx * dx + dz * dz) || 1;
      return { ...p, fleeTicks: Math.max(p.fleeTicks, 120), fleeDirection: { x: dx / d, z: dz / d } };
    });
    return { ...crime, witnessCount: seen.reports.length };
  });
  const rams = witnessedCrimes.filter((c) => c.kind === 'ram').map((c) => ({ victimId: (c as RamIncident).victimVehicleId, tick: state.tick }));

  const drivenNow = vehicles.find((v) => v.id === drivenId);
  const nextProtagonist: ProtagonistState =
    protagonist.mode === 'driving' && drivenNow
      ? { ...protagonist, position: drivenNow.position, heading: headingOf(drivenNow.rotation) }
      : protagonist.mode === 'on-foot'
        ? (() => {
            const position = scene.foot ? footPosition(scene.foot) : protagonist.position;
            const moved = Math.sqrt((position.x - protagonist.position.x) ** 2 + (position.z - protagonist.position.z) ** 2);
            return {
              ...protagonist,
              position,
              heading: walked?.heading ?? protagonist.heading,
              verticalSpeed: walked?.verticalSpeed ?? 0,
              groundSpeed: moved / TICK_SECONDS,
            };
          })()
        : protagonist;

  const lawUpdate = updateLaw(
    { ...state.law, police: patrol.police, money },
    lawContext(vehicles, nextProtagonist),
    witnessedCrimes.map((incident, i) => ({ incident, policeWitnesses: policeSaw[i] ?? 0 })),
    reports,
    rng,
  );
  rng = lawUpdate.rngState;

  // Jobs move on after the law: an arrest this tick fails the Job.
  const jobTick = updateJobs(accepted.jobs, {
    tick: state.tick,
    layout: scene.layout,
    graph: scene.graph,
    protagonist: nextProtagonist,
    vehicles,
    heat: lawUpdate.law.heat,
    arrested: lawUpdate.incidents.some((i) => i.kind === 'arrest'),
    newWitnesses: witnessedCrimes.reduce((n, c) => n + c.witnessCount, 0),
    takings: witnessedCrimes.flatMap((c) => (c.kind === 'vehicle-taken' ? [{ vehicleId: c.vehicleId, witnesses: c.witnessCount }] : [])),
    tail: tailSight(scene, accepted.jobs, vehicles, nextProtagonist),
  });
  let law: LawState = { ...lawUpdate.law, money: lawUpdate.law.money + jobTick.earned };
  if (jobTick.alarm) {
    // The crew's job sets off an alarm: a caller describes the car they piled into.
    const { at, vehicle } = jobTick.alarm;
    law = raiseAlarm(law, state.tick, at, ALARM_HEAT);
    const call: Report = {
      id: nextReportId++,
      tick: state.tick,
      incidentKind: 'crew-collected',
      witness: { kind: 'caller', id: -1 },
      district: districtAt(scene.layout, at.x, at.z),
      position: { x: at.x, y: 0, z: at.z },
      vehicleType: { value: vehicle.type, confidence: 1 },
      colour: { value: vehicle.colour, confidence: 1 },
      outfit: null,
    };
    reports = [...reports, call].slice(-MAX_REPORTS);
  }
  if (jobTick.heatPenalty > 0) law = addHeat(law, state.tick, nextProtagonist.position, jobTick.heatPenalty);

  const newIncidents = [...accepted.incidents, ...lawUpdate.incidents, ...jobTick.incidents];
  const stats: NightStats = {
    ...state.stats,
    peakHeat: Math.max(state.stats.peakHeat, law.heat),
    jobsCompleted: state.stats.jobsCompleted + newIncidents.filter((i) => i.kind === 'job-completed').length,
    jobsFailed: state.stats.jobsFailed + newIncidents.filter((i) => i.kind === 'job-failed').length,
    arrests: state.stats.arrests + newIncidents.filter((i) => i.kind === 'arrest').length,
  };

  const stepped: WorldState = {
    ...state,
    stats,
    tick: state.tick + 1,
    rngState: rng,
    protagonist: nextProtagonist,
    vehicles,
    nextVehicleId,
    traffic,
    pedestrians: walkers,
    nextPedestrianId,
    district: districtAt(scene.layout, nextProtagonist.position.x, nextProtagonist.position.z),
    interactHeld: input.interact,
    pendingIncidents: [...state.pendingIncidents, ...accepted.incidents, ...witnessedCrimes, ...lawUpdate.incidents, ...jobTick.incidents],
    law,
    jobs: jobTick.jobs,
    reports,
    nextReportId,
    lastWitnessedTick,
    recentRams: [...state.recentRams.filter((r) => state.tick - r.tick < RAM_COOLDOWN_TICKS), ...rams],
  };
  // Units that made an arrest leave the scene, and a failed Snatch's untaken marked car is cleared.
  const dismissed = new Set([...lawUpdate.law.dismissed, ...(jobTick.removeVehicle === undefined ? [] : [jobTick.removeVehicle])]);
  dismissed.forEach((id) => {
    const body = scene.vehicles.get(id);
    if (body) removeVehicleBody(scene.world, body);
    scene.vehicles.delete(id);
  });
  const cleared = dismissed.size > 0 ? { ...stepped, vehicles: stepped.vehicles.filter((v) => !dismissed.has(v.id)) } : stepped;
  const populated = maintainPopulation(cleared, scene);
  return { ...populated, interaction: offerFor(populated, scene) };
}

/** What interact would do next tick: a service she is stopped at comes first, then a vehicle within reach. */
function offerFor(state: WorldState, scene: PhysicsScene): InteractionOffer {
  const { protagonist, vehicles } = state;
  const car = protagonist.mode === 'driving' ? (vehicles.find((v) => v.id === protagonist.vehicleId) ?? null) : null;
  // A Job marker she is standing at comes first (no accepting once the Night is over). Then, on
  // foot, a vehicle within reach: she can step away from it to use a stash.
  const job = nightProgress(state) < 1 ? offerAt(state.jobs, protagonist, vehicles) : null;
  if (job) return { kind: 'accept-job', jobId: job.id, jobKind: job.kind, payout: job.payout };
  const vehicleOffer = interactionOffer(protagonist, vehicles);
  if (vehicleOffer) return vehicleOffer;
  const service = serviceAt(scene.layout.services, protagonist, car);
  if (service) {
    const watched = watchedByPolice(scene.world, state.law.police.map((p) => p.vehicleId), vehicles, protagonist);
    return serviceOffer(service, watched, state.law.money);
  }
  return null;
}

const jolt = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number =>
  Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);

/**
 * Did the car she is driving just slam into another vehicle? Blame needs all of: physical contact
 * between the two chassis this tick, a real jolt to her car, and her doing the closing (she was
 * driving at the victim faster than it was coming at her). Being hit, a hard landing or a crash
 * between two other cars nearby never counts. One Incident per pair per cooldown.
 */
function detectRams(
  state: WorldState,
  scene: PhysicsScene,
  before: readonly VehicleState[],
  after: readonly VehicleState[],
  drivenId: number,
): RamIncident[] {
  if (state.protagonist.mode !== 'driving') return [];
  const prior = new Map(before.map((v) => [v.id, v]));
  const now = new Map(after.map((v) => [v.id, v]));
  const car = now.get(drivenId);
  const carBefore = prior.get(drivenId);
  const body = scene.vehicles.get(drivenId);
  if (!car || !carBefore || !body || jolt(car.velocity, carBefore.velocity) < RAM_JOLT) return [];

  const byCollider = new Map<number, number>();
  scene.vehicles.forEach((v, id) => {
    if (id !== drivenId) byCollider.set(v.body.collider(0).handle, id);
  });
  const touching: number[] = [];
  scene.world.contactPairsWith(body.body.collider(0), (other) => {
    const id = byCollider.get(other.handle);
    if (id !== undefined) touching.push(id);
  });

  const closing = (victimId: number): number => {
    const v = prior.get(victimId);
    if (!v) return 0;
    const dx = v.position.x - carBefore.position.x;
    const dz = v.position.z - carBefore.position.z;
    const d = Math.sqrt(dx * dx + dz * dz) || 1;
    const mine = (carBefore.velocity.x * dx + carBefore.velocity.z * dz) / d;
    const theirs = -(v.velocity.x * dx + v.velocity.z * dz) / d;
    return mine >= RAM_APPROACH && mine > theirs ? mine : 0;
  };
  const victim = touching
    .filter((id) => !state.recentRams.some((r) => r.victimId === id && state.tick - r.tick < RAM_COOLDOWN_TICKS))
    .map((id) => ({ id, closing: closing(id) }))
    .filter((v) => v.closing > 0)
    .sort((a, b) => b.closing - a.closing || a.id - b.id)[0];
  if (!victim) return [];
  return [
    {
      kind: 'ram',
      tick: state.tick,
      vehicleId: car.id,
      victimVehicleId: victim.id,
      vehicleType: car.type,
      colour: car.colour,
      district: districtAt(scene.layout, car.position.x, car.position.z),
      position: car.position,
      outfit: state.protagonist.outfit,
      witnessCount: 0,
    },
  ];
}

/** Who might see a crime: everyone on the pavement, and every traffic driver at the wheel. */
function onlookers(pedestrians: readonly Pedestrian[], vehicles: readonly VehicleState[]): Onlooker[] {
  return [
    ...pedestrians.map((p): Onlooker => ({ kind: 'pedestrian', id: p.id, eye: { ...p.position, y: PEDESTRIAN_EYE } })),
    ...vehicles
      .filter((v) => v.driver === 'traffic' || v.driver === 'police')
      .map((v): Onlooker => ({
        kind: v.driver === 'police' ? 'police' : 'driver',
        id: v.id,
        eye: { ...v.position, y: v.position.y + DRIVER_EYE },
      })),
  ];
}

export function elapsedSeconds(state: WorldState): number {
  return state.tick * TICK_SECONDS;
}

/** 0 at dusk, 1 at dawn. */
export function nightProgress(state: WorldState): number {
  return Math.min(1, elapsedSeconds(state) / state.nightSeconds);
}
