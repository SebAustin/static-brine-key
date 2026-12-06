import { districtAt, NEUTRAL_INPUT, nextRandom, type PlayerInput, type RoadGraph, type Snapshot, type Vec2, type VehicleState, type WorldLayout } from '../sim';
import { createNavigator } from './navigator';

/**
 * A scripted player. Each tick it reads the snapshot and returns the same input a player would give
 * (stick, throttle, brake, interact), so everything it does goes through the game's own rules.
 * It takes Jobs, follows their objectives, resprays when hot, takes cars when it needs one, and
 * from time to time does something careless (a detour, bailing out), so runs cover odd paths too.
 */
export interface Bot {
  input(snapshot: Snapshot): PlayerInput;
}

export interface BotOptions {
  /** Tonight's layout (closed Districts and all) and its drivable road graph. */
  readonly layout: WorldLayout;
  readonly graph: RoadGraph;
  readonly seed: number;
}

const distance = (a: Vec2, b: Vec2) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const flat = (v: { x: number; z: number }): Vec2 => ({ x: v.x, z: v.z });

/** Seconds of game time between careless moments, on average. */
const MISCHIEF_EVERY = 90;
/** Keep this far behind a Tail's car. */
const TAIL_GAP = 40;

export function createBot({ layout, graph, seed }: BotOptions): Bot {
  const nav = createNavigator(graph);
  let rng = (seed * 2654435761) >>> 0;
  let pressedLast = false;
  let wander: Vec2 | null = null;
  let detourUntil = 0;
  /** Where she was when last seen making headway, to notice a car going nowhere. */
  let headway = { x: 0, z: 0, at: 0 };
  /** Cars it gave up on (wedged, flipped, wrecked): never climb back into one. */
  const abandoned = new Set<number>();

  const roll = () => {
    const r = nextRandom(rng);
    rng = r.state;
    return r.value;
  };

  /** Press interact as an edge: never on two ticks running, so each press counts once. */
  const press = (base: PlayerInput = NEUTRAL_INPUT): PlayerInput => {
    if (pressedLast) {
      pressedLast = false;
      return base;
    }
    pressedLast = true;
    return { ...base, interact: true };
  };
  const release = (input: PlayerInput): PlayerInput => {
    pressedLast = false;
    return input;
  };

  const randomNode = (): Vec2 => {
    const node = graph.nodes[Math.floor(roll() * graph.nodes.length)];
    return node ? { x: node.x, z: node.z } : { x: 0, z: 0 };
  };

  /** Usable cars nearby to take (or her own), nearest first. */
  const nearestCar = (s: Snapshot): VehicleState | undefined =>
    s.vehicles
      .filter((v) => v.owner !== 'police' && !v.stalled && v.type !== 'scooter' && v.driver !== 'police' && !abandoned.has(v.id))
      .sort((a, b) => distance(a.position, s.protagonist.position) - distance(b.position, s.protagonist.position))[0];

  /** On foot: get into a particular car (walk up, press interact when it is offered). */
  const boardCar = (s: Snapshot, car: VehicleState): PlayerInput => {
    const offer = s.interaction;
    if (offer && (offer.kind === 'enter' || offer.kind === 'take') && offer.vehicleId === car.id) return press();
    return release(nav.steer(s, flat(car.position), 1.2));
  };

  /** Stand still: brake down, then the handbrake (holding the brake at a standstill reverses). */
  const hold = (snap: Snapshot): PlayerInput =>
    (snap.vehicle?.speed ?? 0) > 0.5 ? { ...NEUTRAL_INPUT, brake: 1 } : { ...NEUTRAL_INPUT, handbrake: true };

  /** Driving: stop and get out. */
  const getOut = (s: Snapshot): PlayerInput => {
    const speed = Math.abs(s.vehicle?.speed ?? 0);
    if (speed > 1) return release(hold(s));
    return press();
  };

  /** Stop in place and press interact when the wanted offer is up. */
  const stopAndPress = (s: Snapshot, kind: string): PlayerInput => {
    const speed = Math.abs(s.vehicle?.speed ?? 0);
    if (speed > 0.5) return release(hold(s));
    return s.interaction?.kind === kind ? press() : release(hold(s));
  };

  /** Hot on a Getaway: a respray cools her fastest. */
  const nearestRespray = (s: Snapshot) =>
    layout.services
      .filter((v) => {
        const d = districtAt(layout, v.position.x, v.position.z);
        return v.kind === 'respray' && (d === null || !s.closedDistricts.includes(d));
      })
      .sort((a, b) => distance(a.position, s.protagonist.position) - distance(b.position, s.protagonist.position))[0];

  const jobInput = (s: Snapshot): PlayerInput | null => {
    const job = s.job;
    if (!job) return null;
    const o = job.objective;
    const driving = s.vehicle !== null;
    switch (o.kind) {
      case 'collect-crew':
      case 'reach-drop-off':
        if (!driving) {
          const car = nearestCar(s);
          return car ? boardCar(s, car) : release(nav.steer(s, o.at));
        }
        return release(nav.steer(s, o.at, 3));
      case 'crew-boarding':
        return release(hold(s));
      case 'need-car': {
        if (driving) return getOut(s);
        const car = nearestCar(s);
        return car ? boardCar(s, car) : release(nav.steer(s, o.at));
      }
      case 'lose-heat': {
        const shop = s.money >= 150 ? nearestRespray(s) : undefined;
        if (driving && shop && distance(s.protagonist.position, shop.position) < 4) return stopAndPress(s, 'respray');
        if (driving && shop) return release(nav.steer(s, shop.position, 2));
        return release(nav.steer(s, o.at, 3));
      }
      case 'take-target': {
        const target = s.vehicles.find((v) => v.id === job.vehicleId);
        if (!target) return release(nav.steer(s, o.at, 12));
        if (driving && s.vehicle?.id === target.id) return release(NEUTRAL_INPUT);
        if (driving) return distance(s.protagonist.position, target.position) < 14 ? getOut(s) : release(nav.steer(s, flat(target.position), 12));
        return boardCar(s, target);
      }
      case 'return-to-crew':
      case 'return-to-target': {
        const car = s.vehicles.find((v) => v.id === job.vehicleId);
        if (!car) return release(NEUTRAL_INPUT);
        if (driving) return getOut(s);
        return boardCar(s, car);
      }
      case 'tail': {
        if (!driving) {
          const car = nearestCar(s);
          return car ? boardCar(s, car) : release(NEUTRAL_INPUT);
        }
        const gap = distance(s.protagonist.position, o.at);
        if (gap < TAIL_GAP - 5) return release(hold(s));
        return release(nav.steer(s, o.at, TAIL_GAP));
      }
      default:
        return null;
    }
  };

  return {
    input(s) {
      if (s.dawn) return release(NEUTRAL_INPUT);
      const now = s.elapsedSeconds;
      // A wreck goes nowhere: get out and find another car. Same for a car that has made no
      // headway for a while (wedged, or on its side): bail out on foot.
      const p = s.protagonist.position;
      if (!s.vehicle || distance(p, headway) > 4) headway = { x: p.x, z: p.z, at: now };
      const waiting = s.job?.objective.kind === 'crew-boarding';
      if (s.vehicle && (s.vehicle.stalled || (!waiting && now - headway.at > 20))) {
        abandoned.add(s.vehicle.id);
        return getOut(s);
      }

      // Now and then, something careless: a detour somewhere random, or bailing out on foot.
      if (roll() < 1 / (MISCHIEF_EVERY * 60)) {
        if (roll() < 0.5) {
          wander = randomNode();
          detourUntil = now + 20;
          nav.reset();
        } else if (s.vehicle) {
          return getOut(s);
        }
      }
      if (now < detourUntil && wander && s.vehicle) return release(nav.steer(s, wander, 8));

      const forJob = jobInput(s);
      if (forJob) return forJob;

      // No Job: take the nearest one on offer, by car if possible.
      const offer = [...s.jobOffers].sort((a, b) => distance(a.marker, s.protagonist.position) - distance(b.marker, s.protagonist.position))[0];
      if (!s.vehicle) {
        const car = nearestCar(s);
        if (car && distance(car.position, s.protagonist.position) < 60) return boardCar(s, car);
      }
      if (offer) {
        if (s.interaction?.kind === 'accept-job') return stopAndPress(s, 'accept-job');
        return release(nav.steer(s, offer.marker, 5));
      }
      // Nothing on offer: cruise somewhere.
      if (!wander || distance(s.protagonist.position, wander) < 10) {
        wander = randomNode();
        nav.reset();
      }
      return release(nav.steer(s, wander, 8));
    },
  };
}
