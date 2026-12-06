import { distancesTo, nearestNode, NEUTRAL_INPUT, type PlayerInput, type RoadGraph, type Snapshot, type Vec2 } from '../sim';

/**
 * Gets a bot somewhere on Brine Key with the same inputs a player has: shortest path over the
 * Night's road network, then steering at the next junction, slowing for turns, and backing out when
 * stuck. Drives on the road centre line (bots are not careful drivers; the game must cope).
 */
export interface Navigator {
  /** Input to head for `target`, stopping within `arrive` metres. */
  steer(snapshot: Snapshot, target: Vec2, arrive?: number): PlayerInput;
  /** Forget the current route (after the target changes a lot). */
  reset(): void;
}

const CRUISE = 11;
/** Keep this far right of the line to the next junction: roughly the traffic lane. */
const KEEP_RIGHT = 3;
/** Brake for anything in this box ahead of the car. */
const LOOK_AHEAD = 14;
const LOOK_WIDTH = 2.2;
const TURN_SPEED = 6;
const DIRECT_RANGE = 45;
const WAYPOINT_REACHED = 9;
/** Making less than STUCK_PROGRESS metres of headway in STUCK_TICKS means pinned against something. */
const STUCK_TICKS = 120;
const STUCK_PROGRESS = 2.5;
const REVERSE_TICKS = 70;

const distance = (a: Vec2, b: Vec2) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);

/** Steer toward a point, as a player turning the stick: returns -1..1. */
function steerToward(snapshot: Snapshot, aim: Vec2): { steer: number; error: number } {
  const { position, heading } = snapshot.protagonist;
  const wanted = Math.atan2(aim.x - position.x, aim.z - position.z);
  const error = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
  return { steer: Math.max(-1, Math.min(1, -error * 2.5)), error };
}

export function createNavigator(graph: RoadGraph): Navigator {
  const tables = new Map<number, Float64Array>();
  let waypoint: number | null = null;
  let goalNode: number | null = null;
  /** Past the junction nearest the target: head straight for it. */
  let finalLeg = false;
  let check = { x: 0, z: 0, tick: -1 };
  let ticks = 0;
  let reversing = 0;
  /** On foot: a point to one side to walk round whatever is in the way, and which side was tried last. */
  let detour: { x: number; z: number; until: number } | null = null;
  let side = 1;

  const tableFor = (node: number) => {
    let dist = tables.get(node);
    if (!dist) {
      dist = distancesTo(graph, node);
      tables.set(node, dist);
    }
    return dist;
  };

  /** The next junction on the shortest way to the goal, from the one just reached. */
  const nextFrom = (node: number, dist: Float64Array): number => {
    let best = node;
    let bestCost = Infinity;
    (graph.outgoing.get(node) ?? []).forEach((id) => {
      const edge = graph.edges[id]!;
      const cost = edge.length + dist[edge.to]!;
      if (cost < bestCost) {
        bestCost = cost;
        best = edge.to;
      }
    });
    return best;
  };

  return {
    reset() {
      waypoint = null;
      goalNode = null;
      finalLeg = false;
    },
    steer(snapshot, target, arrive = 4) {
      const here = snapshot.protagonist.position;
      const away = distance(here, target);
      const driving = snapshot.vehicle !== null;
      const speed = snapshot.vehicle?.speed ?? 0;

      ticks++;
      if (away <= arrive) {
        check = { x: here.x, z: here.z, tick: ticks };
        if (!driving) return NEUTRAL_INPUT;
        return speed > 0.5 ? { ...NEUTRAL_INPUT, brake: 1 } : speed < -0.5 ? { ...NEUTRAL_INPUT, throttle: 1 } : { ...NEUTRAL_INPUT, handbrake: true };
      }

      // Stuck against something: back out for a moment, then try again.
      if (driving) {
        if (check.tick < 0 || distance(here, check) > STUCK_PROGRESS) check = { x: here.x, z: here.z, tick: ticks };
        else if (ticks - check.tick > STUCK_TICKS && reversing === 0) {
          reversing = REVERSE_TICKS;
          check = { x: here.x, z: here.z, tick: ticks + REVERSE_TICKS };
        }
        if (reversing > 0) {
          reversing--;
          return { ...NEUTRAL_INPUT, brake: 1, steer: reversing % 120 < 60 ? 0.8 : -0.8 };
        }
      }

      let aim: Vec2 = target;
      // On foot too: the roads are the open ways through the island.
      if (away > DIRECT_RANGE && graph.nodes.length > 0) {
        const goal = nearestNode(graph, target);
        const dist = tableFor(goal);
        if (goal !== goalNode || waypoint === null) {
          goalNode = goal;
          waypoint = nearestNode(graph, here);
          finalLeg = false;
        }
        const node = graph.nodes[waypoint]!;
        if (distance(here, node) < WAYPOINT_REACHED) {
          if (waypoint === goal) finalLeg = true;
          else waypoint = nextFrom(waypoint, dist);
        }
      }
      if (away > DIRECT_RANGE && graph.nodes.length > 0 && !finalLeg && waypoint !== null) {
        const next = graph.nodes[waypoint]!;
        // Aim a little right of the junction (as seen from here) to drive in the right-hand lane.
        const dx = next.x - here.x;
        const dz = next.z - here.z;
        const d = Math.sqrt(dx * dx + dz * dz) || 1;
        const keep = driving ? KEEP_RIGHT : 0;
        aim = { x: next.x + (-dz / d) * keep, z: next.z + (dx / d) * keep };
      }

      const { steer, error } = steerToward(snapshot, aim);
      if (!driving) {
        // Walking into something: step back and round it, to one side and then the other.
        if (check.tick < 0 || distance(here, check) > 1.5) check = { x: here.x, z: here.z, tick: ticks };
        else if (ticks - check.tick > 90 && !detour) {
          side = -side;
          const h = snapshot.protagonist.heading;
          // Half back, half sideways from the way she was facing.
          detour = { x: here.x - Math.sin(h) * 4 + Math.cos(h) * 8 * side, z: here.z - Math.cos(h) * 4 - Math.sin(h) * 8 * side, until: ticks + 180 };
          check = { x: here.x, z: here.z, tick: ticks };
        }
        if (detour) {
          if (ticks > detour.until || distance(here, detour) < 1.5) detour = null;
          else {
            const round = steerToward(snapshot, detour);
            return { ...NEUTRAL_INPUT, steer: round.steer, throttle: Math.abs(round.error) < 0.9 ? 1 : 0 };
          }
        }
        return { ...NEUTRAL_INPUT, steer, throttle: Math.abs(error) < 0.9 ? 1 : 0 };
      }
      const toAim = distance(here, aim);
      // Something close ahead (traffic, a parked car, a person): stop for it.
      const facing = { x: Math.sin(snapshot.protagonist.heading), z: Math.cos(snapshot.protagonist.heading) };
      const blocked = [...snapshot.vehicles.filter((v) => v.id !== snapshot.vehicle?.id).map((v) => v.position), ...snapshot.pedestrians.map((p) => p.position)].some((p) => {
        const rx = p.x - here.x;
        const rz = p.z - here.z;
        const ahead = rx * facing.x + rz * facing.z;
        const side = Math.abs(rx * facing.z - rz * facing.x);
        return ahead > 1 && ahead < LOOK_AHEAD && side < LOOK_WIDTH;
      });
      if (blocked && speed > 0.5) return { ...NEUTRAL_INPUT, steer, brake: 1 };
      const wanted = Math.abs(error) > 0.6 || toAim < 18 ? TURN_SPEED : Math.min(CRUISE, 4 + away / 4);
      return {
        ...NEUTRAL_INPUT,
        steer,
        throttle: speed < wanted ? Math.min(1, (wanted - speed) / 4) : 0,
        brake: speed > wanted + 2 ? Math.min(1, (speed - wanted) / 5) : 0,
      };
    },
  };
}
