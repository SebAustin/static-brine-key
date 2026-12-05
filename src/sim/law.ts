import { TICK_SECONDS } from './constants';
import { activeReports, cool, COOL_DELAY_TICKS, crimeHeat, heatLevel, matchesReport, SIGHTING_HEAT, MAX_HEAT, type HeatView } from './heat';
import type { ArrestIncident, Incident } from './incident';
import type { PlayerInput } from './input';
import { districtAt, type WorldLayout } from './layout';
import { headingOf, type Vec2 } from './math';
import { distancesTo, nearestNode, policeCanSee, pursue, routeToward, type PoliceAgent, type PoliceMode } from './police';
import type { ProtagonistState } from './protagonist';
import type { RoadGraph } from './road-graph';
import { driveTraffic, edgeForSpawn, chooseNextEdge, obstacleFor, speedLimit, type TrafficAgent } from './traffic';
import type { VehicleState } from './vehicle';
import type { RAPIER } from './physics';

/** The police side of a Night's state. */
export interface LawState {
  readonly police: readonly PoliceAgent[];
  readonly heat: number;
  /** Last tick police saw a suspect, or heard of a fresh crime: cooling waits after this. */
  readonly lastAlertTick: number;
  /** Last tick a unit actually had eyes on her as a suspect. */
  readonly lastSightingTick: number;
  /** Last tick she matched an active Report: if that was after the last alert, she has since changed her look. */
  readonly lastMatchTick: number;
  /** Where police think she is. */
  readonly lastKnown: Vec2 | null;
  /** Tick of her last arrest: Reports before it are settled. */
  readonly settledAt: number;
  /** Consecutive ticks she has been boxed in. */
  readonly boxedTicks: number;
  /** No arrest before this tick: after one, she is given time to drive off. */
  readonly graceUntil: number;
  /** Units that made an arrest and are leaving the scene (despawned out of the way). */
  readonly dismissed: readonly number[];
  readonly money: number;
}

export const NEVER = -1_000_000;
/** Boxed in this long (with her nearly stopped) is an arrest. */
const ARREST_TICKS = Math.round(2.5 * 60);
const BOX_DISTANCE = 8;
const ON_FOOT_BOX_DISTANCE = 4;
const BOXED_SPEED = 1.5;
export const ARREST_FINE = 250;
/** Units within this distance of an arrest leave with it. */
const SCENE_RADIUS = 40;
/** After an arrest she cannot be arrested again for this long. */
const ARREST_GRACE_TICKS = 30 * 60;
/** Pursuers keep chasing this long after losing sight before falling back to a search. */
const PURSUIT_MEMORY_TICKS = 2 * 60;
const SEARCH_BASE_SPEED = 18;
/** Pursuers out of sight race along the roads at this speed. */
const PURSUIT_ROAD_SPEED = 30;
/** Within this distance a pursuer drives straight at her even without a clear line of sight. */
const DIRECT_RANGE = 30;

export interface RouteCache {
  node: number;
  dist: Float64Array;
}

export interface LawContext {
  readonly world: RAPIER.World;
  readonly graph: RoadGraph;
  readonly layout: WorldLayout;
  readonly tick: number;
  readonly protagonist: ProtagonistState;
  readonly vehicles: readonly VehicleState[];
  readonly traffic: readonly TrafficAgent[];
  /** Mutable cache of road distances to the last known position (owned by the scene). */
  readonly route: { current: RouteCache | null };
}

export function heatView(law: LawState): HeatView {
  const pursued = law.police.some((p) => p.mode === 'pursue');
  return {
    value: Math.round(law.heat * 10) / 10,
    level: heatLevel(law.heat),
    status: law.heat <= 0 ? 'cold' : pursued ? 'pursued' : 'searching',
  };
}

function suspectOf(context: LawContext) {
  const { protagonist, vehicles } = context;
  const vehicle = protagonist.mode === 'driving' ? (vehicles.find((v) => v.id === protagonist.vehicleId) ?? null) : null;
  // On foot her velocity is her heading at the ground speed she actually covered.
  const footSpeed = protagonist.mode === 'on-foot' ? protagonist.groundSpeed : 0;
  return {
    vehicle,
    position: protagonist.position,
    velocity: vehicle?.velocity ?? { x: Math.sin(protagonist.heading) * footSpeed, y: 0, z: Math.cos(protagonist.heading) * footSpeed },
    heading: protagonist.heading,
  };
}

function routeFor(context: LawContext, target: Vec2): Float64Array {
  const node = nearestNode(context.graph, target);
  if (context.route.current?.node !== node) {
    context.route.current = { node, dist: distancesTo(context.graph, node) };
  }
  return context.route.current.dist;
}

/** Inputs for every police car this tick, and their updated lane state. */
export function policeInputs(law: LawState, context: LawContext, rngState: number) {
  const byId = new Map(context.vehicles.map((v) => [v.id, v]));
  const suspect = suspectOf(context);
  const obstacles = context.vehicles.map(obstacleFor);
  const inputs = new Map<number, PlayerInput>();
  let rng = rngState;
  const level = heatLevel(law.heat);
  const police = law.police.map((agent) => {
    const car = byId.get(agent.vehicleId);
    if (!car) return agent;
    // A pursuer that can see her (or is right on her) drives straight at her; one that cannot races
    // along the roads to her live position. Steering straight at her through buildings got units stuck.
    const close = (car.position.x - suspect.position.x) ** 2 + (car.position.z - suspect.position.z) ** 2 < DIRECT_RANGE ** 2;
    const direct = agent.mode === 'pursue' && (close || policeCanSee(context.world, car, suspect.position));
    if (direct) {
      inputs.set(agent.vehicleId, pursue(car, suspect, agent.slot));
      return { ...agent, direct: true };
    }
    let current = agent;
    if (agent.direct) {
      const rejoined = rejoinLane(agent, car, context.graph, rng);
      rng = rejoined.rngState;
      current = { ...rejoined.agent, direct: false };
    }
    const base = {
      graph: context.graph,
      tick: context.tick,
      obstacles,
      agents: context.traffic,
      vehicles: byId,
    };
    // Out of every unit's sight they head for where she was last seen, not where she really is.
    const seenLastTick = context.tick - law.lastSightingTick <= 1;
    const target = agent.mode === 'pursue' && seenLastTick ? { x: suspect.position.x, z: suspect.position.z } : law.lastKnown;
    const searching = agent.mode !== 'patrol' && target !== null;
    const dist = searching ? routeFor(context, target) : null;
    const result = driveTraffic(
      current.lane,
      car,
      searching
        ? {
            ...base,
            siren: true,
            limit: agent.mode === 'pursue' ? PURSUIT_ROAD_SPEED : SEARCH_BASE_SPEED + 2 * level,
            routeNext: (edge) => routeToward(context.graph, dist!, edge),
          }
        : { ...base, limit: speedLimit(districtAt(context.layout, car.position.x, car.position.z)) * 1.1 },
      rng,
    );
    rng = result.rngState;
    inputs.set(agent.vehicleId, result.input);
    return { ...current, lane: result.agent };
  });
  return { inputs, police, rngState: rng };
}

/** Put a unit back on the road network after a chase took it off its lane. */
function rejoinLane(agent: PoliceAgent, car: VehicleState, graph: RoadGraph, rngState: number): { agent: PoliceAgent; rngState: number } {
  const edge = edgeForSpawn(graph, { position: car.position, heading: headingOf(car.rotation) });
  if (!edge) return { agent, rngState };
  const next = chooseNextEdge(graph, edge, rngState);
  return {
    agent: { ...agent, lane: { ...agent.lane, edgeId: edge.id, nextEdgeId: next.edgeId, waitingSince: null, cleared: false } },
    rngState: next.rngState,
  };
}

export interface LawUpdate {
  readonly law: LawState;
  readonly incidents: readonly ArrestIncident[];
  readonly rngState: number;
}

/**
 * After a tick's physics and Witnesses: raise Heat for witnessed crimes, see whether police can see
 * a matching suspect, set each unit's mode, cool Heat out of sight, and arrest her if boxed in.
 */
export function updateLaw(
  law: LawState,
  context: LawContext,
  crimes: readonly { incident: Incident; policeWitnesses: number }[],
  reports: Parameters<typeof activeReports>[0],
  rngState: number,
): LawUpdate {
  const { tick, protagonist, vehicles } = context;
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  const suspect = suspectOf(context);
  let heat = law.heat;
  let lastAlertTick = law.lastAlertTick;
  let lastSightingTick = law.lastSightingTick;
  let lastKnown = law.lastKnown;
  let lastMatchTick = law.lastMatchTick;
  let rng = rngState;

  crimes.forEach(({ incident, policeWitnesses }) => {
    const added = crimeHeat(incident, policeWitnesses);
    if (added <= 0) return;
    heat = Math.min(MAX_HEAT, heat + added);
    lastAlertTick = tick;
    lastKnown = { x: incident.position.x, z: incident.position.z };
  });

  const matches = matchesReport(protagonist, suspect.vehicle, activeReports(reports, tick, law.settledAt));
  if (matches) lastMatchTick = tick;
  const looksWanted = matches || crimes.some((c) => c.policeWitnesses > 0);
  const spotted =
    looksWanted &&
    law.police.some((p) => {
      const car = byId.get(p.vehicleId);
      return car !== undefined && policeCanSee(context.world, car, protagonist.position);
    });
  if (spotted) {
    heat = Math.min(MAX_HEAT, Math.max(heat, SIGHTING_HEAT));
    lastAlertTick = tick;
    lastSightingTick = tick;
    lastKnown = { x: protagonist.position.x, z: protagonist.position.z };
  }
  // She matched a Report after the last alert and no longer does: she changed her paint, clothes or
  // vehicle, so there is nothing to wait out and Heat cools at once. Reports that never described her
  // (a Witness got it wrong) earn no such shortcut.
  const wentCold = !looksWanted && lastMatchTick >= lastAlertTick;
  heat = cool(heat, wentCold ? COOL_DELAY_TICKS : tick - lastAlertTick, TICK_SECONDS);

  // Modes, shared over the radio: while any unit has eyes on her (or had, a moment ago) they all
  // chase; otherwise they search her last known position while Heat lasts, then go back to patrol.
  const inPursuit = heat > 0 && tick - lastSightingTick < PURSUIT_MEMORY_TICKS;
  const police = law.police.map((agent) => {
    const car = byId.get(agent.vehicleId);
    const mode: PoliceMode = heat <= 0 ? 'patrol' : inPursuit ? 'pursue' : 'search';
    if (mode !== 'pursue' && agent.direct && car) {
      const rejoined = rejoinLane({ ...agent, mode }, car, context.graph, rng);
      rng = rejoined.rngState;
      return { ...rejoined.agent, direct: false };
    }
    return { ...agent, mode };
  });

  // Boxed in: nearly stopped with police all round (or one officer beside her on foot).
  const reach = protagonist.mode === 'driving' ? BOX_DISTANCE : ON_FOOT_BOX_DISTANCE;
  const near = police.filter((p) => {
    const car = byId.get(p.vehicleId);
    if (!car) return false;
    return (car.position.x - protagonist.position.x) ** 2 + (car.position.z - protagonist.position.z) ** 2 < reach * reach;
  }).length;
  const speed = Math.sqrt(suspect.velocity.x ** 2 + suspect.velocity.z ** 2);
  // Only a suspect they have just had eyes on can be arrested: Heat alone is not enough, so a
  // non-matching car parked where police are searching is left alone.
  const wanted = heat > 0 && tick - lastSightingTick < PURSUIT_MEMORY_TICKS;
  const boxed = wanted && tick >= law.graceUntil && speed < BOXED_SPEED && near >= (protagonist.mode === 'driving' ? 2 : 1);
  const boxedTicks = boxed ? law.boxedTicks + 1 : 0;

  if (boxedTicks >= ARREST_TICKS) {
    const fine = Math.min(law.money, ARREST_FINE);
    const arrest: ArrestIncident = {
      kind: 'arrest',
      tick,
      district: districtAt(context.layout, protagonist.position.x, protagonist.position.z),
      position: protagonist.position,
      outfit: protagonist.outfit,
      witnessCount: 0,
      fine,
      vehicleType: suspect.vehicle?.type ?? null,
      colour: suspect.vehicle?.colour ?? null,
    };
    // The units at the scene book her and leave: they are cleared away so she is not boxed in again.
    // The rest go back on patrol, rejoining the road network they chased her off.
    const dismissed = police
      .filter((p) => {
        const car = byId.get(p.vehicleId);
        return car !== undefined && (car.position.x - protagonist.position.x) ** 2 + (car.position.z - protagonist.position.z) ** 2 < SCENE_RADIUS ** 2;
      })
      .map((p) => p.vehicleId);
    const patrolling = police.filter((p) => !dismissed.includes(p.vehicleId)).map((p) => {
      const car = byId.get(p.vehicleId);
      if (!car) return { ...p, mode: 'patrol' as const };
      const rejoined = rejoinLane({ ...p, mode: 'patrol' }, car, context.graph, rng);
      rng = rejoined.rngState;
      return { ...rejoined.agent, direct: false };
    });
    return {
      law: {
        police: patrolling,
        heat: 0,
        lastAlertTick: NEVER,
        lastSightingTick: NEVER,
        lastMatchTick: NEVER,
        lastKnown: null,
        settledAt: tick,
        boxedTicks: 0,
        graceUntil: tick + ARREST_GRACE_TICKS,
        dismissed,
        money: law.money - fine,
      },
      incidents: [arrest],
      rngState: rng,
    };
  }
  return {
    law: { ...law, police, heat, lastAlertTick, lastSightingTick, lastMatchTick, lastKnown, boxedTicks, dismissed: [] },
    incidents: [],
    rngState: rng,
  };
}

/**
 * An alarm she did not see coming (a Getaway crew's job): Heat jumps to at least `heat`, police
 * head for `at`, and the cool-down starts over.
 */
export function raiseAlarm(law: LawState, tick: number, at: Vec2, heat: number): LawState {
  return { ...law, heat: Math.min(MAX_HEAT, Math.max(law.heat, heat)), lastAlertTick: tick, lastKnown: { x: at.x, z: at.z } };
}

/** Add Heat on top of what she has (e.g. a failed Job), restarting the cool-down. */
export function addHeat(law: LawState, tick: number, at: Vec2, amount: number): LawState {
  return { ...law, heat: Math.min(MAX_HEAT, law.heat + amount), lastAlertTick: tick, lastKnown: { x: at.x, z: at.z } };
}

/** How many units work the streets around her at a Heat level. */
export function policeWanted(level: number): number {
  return level <= 0 ? 2 : Math.min(6, 2 + level);
}

/** For the HUD: how close she is to being arrested, 0 to 1. */
export function arrestProgress(law: LawState): number {
  return Math.min(1, law.boxedTicks / ARREST_TICKS);
}

export { COOL_DELAY_TICKS };
