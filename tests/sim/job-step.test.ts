import { describe, expect, it } from 'vitest';
import { followsRoute, jobCarNextEdge, protects, SNATCH_CLEARANCE, SPOT_CLEARANCE, stepJobs, TAIL_SET_OFF_SPEED, TAIL_START_CLEARANCE, type JobWorld } from '../../src/sim/job-step';
import { acceptJob, createJobs, TAIL_SET_OFF, type JobState } from '../../src/sim/jobs';
import { drivableRoads } from '../../src/sim/layout';
import { distancesTo } from '../../src/sim/police';
import type { ProtagonistState } from '../../src/sim/protagonist';
import { roadGraphFor } from '../../src/sim/road-graph';
import type { VehicleState } from '../../src/sim/vehicle';
import { GETAWAY, NORTH, SNATCH, street, TAIL } from './scenarios';

/**
 * The Job module through its own interface: a fake JobWorld stands in for physics and the World,
 * so the Job car's rules are tested directly (the end-to-end Snatch and Tail tests cover the rest).
 */
const layout = street();
const graph = roadGraphFor(drivableRoads(layout));

const onFoot = (x: number, z: number): ProtagonistState =>
  ({ mode: 'on-foot', position: { x, y: 0, z }, heading: NORTH, outfit: 'pink-jacket', verticalSpeed: 0, groundSpeed: 0 }) as unknown as ProtagonistState;
const driving = (x: number, z: number, vehicleId: number): ProtagonistState =>
  ({ mode: 'driving', vehicleId, position: { x, y: 0, z }, heading: NORTH, outfit: 'pink-jacket' }) as unknown as ProtagonistState;
/** A car at (x, z) facing north (identity rotation), moving at `speed`. */
const car = (id: number, x: number, z: number, speed = 0): VehicleState =>
  ({ id, type: 'hatchback', colour: 'teal', position: { x, y: 0.5, z }, rotation: { x: 0, y: 0, z: 0, w: 1 }, speed, stalled: false, damage: 0, driver: null }) as unknown as VehicleState;

function world(over: Partial<JobWorld> = {}): JobWorld {
  return {
    tick: 100,
    layout,
    graph,
    protagonist: onFoot(-3, 0),
    vehicles: [],
    nextVehicleId: 50,
    heat: 0,
    arrested: false,
    newWitnesses: 0,
    takings: [],
    canSee: () => false,
    distancesTo: (node) => distancesTo(graph, node),
    ...over,
  };
}

/** A Job of `site`'s kind, just accepted. */
function accepted(site: typeof SNATCH | typeof TAIL): JobState {
  const jobs = createJobs(graph, layout, [site], 1);
  return acceptJob(jobs, jobs.offers[0]!.id, { tick: 90, layout, protagonist: onFoot(-3, 0), vehicles: [] }).jobs;
}

describe('placing the Job car', () => {
  it("parks a Snatch's car at its kerb spot as soon as she is clear of it, with the id the World offers", () => {
    const spot = SNATCH.target.position;
    const step = stepJobs(accepted(SNATCH), world({ protagonist: onFoot(spot.x, spot.z - SNATCH_CLEARANCE - 1) }));
    expect(step.place).toEqual({ id: 50, type: 'muscle', colour: 'red', position: spot, heading: SNATCH.target.heading });
    expect(step.jobs.active?.vehicleId).toBe(50);
  });

  it('waits while she stands on the spot, or another car is parked on it', () => {
    const spot = SNATCH.target.position;
    expect(stepJobs(accepted(SNATCH), world({ protagonist: onFoot(spot.x, spot.z - SNATCH_CLEARANCE + 1) })).place).toBeNull();
    const blocked = world({ vehicles: [car(7, spot.x, spot.z + SPOT_CLEARANCE - 1)] });
    expect(stepJobs(accepted(SNATCH), blocked).place).toBeNull();
    expect(stepJobs(accepted(SNATCH), world({ vehicles: [car(7, spot.x, spot.z + SPOT_CLEARANCE + 1)] })).place).not.toBeNull();
  });

  it("keeps a Tail's car out of sight until she is well clear of its start", () => {
    const start = TAIL.target.position;
    expect(stepJobs(accepted(TAIL), world({ protagonist: onFoot(start.x, start.z - TAIL_START_CLEARANCE + 1) })).place).toBeNull();
    expect(stepJobs(accepted(TAIL), world({ protagonist: onFoot(start.x, start.z - TAIL_START_CLEARANCE - 1) })).place).not.toBeNull();
  });

  it('places nothing for a Getaway, whose car is hers', () => {
    const getaway = createJobs(graph, layout, [GETAWAY], 1);
    const taken = acceptJob(getaway, getaway.offers[0]!.id, { tick: 90, layout, protagonist: onFoot(-3, 0), vehicles: [] }).jobs;
    expect(stepJobs(taken, world()).place).toBeNull();
  });
});

describe("setting off a Tail's car", () => {
  /** A Tail whose car has been placed, as id 50, at its start. */
  const parked = (): JobState => stepJobs(accepted(TAIL), world({ protagonist: onFoot(-3, -100) })).jobs;
  const start = TAIL.target.position;
  const tailCar = car(50, start.x, start.z);

  it('sets off once she comes near from behind, onto a road that leads to its destination', () => {
    const step = stepJobs(parked(), world({ protagonist: onFoot(start.x, start.z - TAIL_SET_OFF + 5), vehicles: [tailCar] }));
    expect(step.setOff).toMatchObject({ vehicleId: 50 });
    expect(step.setOff!.nextEdgeId).not.toBeNull();
    expect(step.jobs.active?.setOff).toBe(true);
    // Once off, it doesn't set off again.
    expect(stepJobs(step.jobs, world({ protagonist: onFoot(start.x, start.z - 20), vehicles: [tailCar] })).setOff).toBeNull();
  });

  it('stays put once she has taken it: a car with a driver is hers, not traffic', () => {
    const hers = { ...tailCar, driver: 'protagonist' } as VehicleState;
    expect(stepJobs(parked(), world({ protagonist: driving(start.x, start.z, 50), vehicles: [hers] })).setOff).toBeNull();
  });

  it('waits while she is still far off', () => {
    expect(stepJobs(parked(), world({ protagonist: onFoot(start.x, start.z - TAIL_SET_OFF - 5), vehicles: [tailCar] })).setOff).toBeNull();
  });

  it('holds back while she drives fast toward it from in front, but not once she slows', () => {
    const ahead = start.z + 30;
    const fast = world({ protagonist: driving(start.x, ahead, 9), vehicles: [tailCar, car(9, start.x, ahead, -(TAIL_SET_OFF_SPEED + 2))] });
    expect(stepJobs(parked(), fast).setOff).toBeNull();
    const slow = world({ protagonist: driving(start.x, ahead, 9), vehicles: [tailCar, car(9, start.x, ahead, -(TAIL_SET_OFF_SPEED - 2))] });
    expect(stepJobs(parked(), slow).setOff).not.toBeNull();
  });
});

describe("the World's questions about the Job car", () => {
  it('protects the active Job car from upkeep, and nothing else', () => {
    const jobs = stepJobs(accepted(SNATCH), world()).jobs;
    expect(protects(jobs, 50)).toBe(true);
    expect(protects(jobs, 51)).toBe(false);
    expect(protects(accepted(SNATCH), 50)).toBe(false);
  });

  it("routes only a Tail's car (its route is checked as it sets off, above)", () => {
    const roads = { graph, distancesTo: (node: number) => distancesTo(graph, node) };
    expect(jobCarNextEdge(accepted(SNATCH), roads, graph.edges[0]!)).toBeNull();
    const placedTail = stepJobs(accepted(TAIL), world({ protagonist: onFoot(-3, -100) })).jobs;
    const placedSnatch = stepJobs(accepted(SNATCH), world()).jobs;
    expect(followsRoute(placedTail, 50)).toBe(true);
    expect(followsRoute(placedSnatch, 50)).toBe(false);
    expect(protects(placedSnatch, 50)).toBe(true);
  });

  it('fails the Job on an arrest, and frees its Job car to be cleared', () => {
    const placed = stepJobs(accepted(SNATCH), world()).jobs;
    const step = stepJobs(placed, world({ arrested: true, vehicles: [car(50, SNATCH.target.position.x, SNATCH.target.position.z)] }));
    expect(step.jobs.active).toBeNull();
    expect(step.jobs.lastResult).toMatchObject({ outcome: 'failed', kind: 'snatch' });
    expect(step.removeVehicle).toBe(50);
    expect(step.place).toBeNull();
  });
});
