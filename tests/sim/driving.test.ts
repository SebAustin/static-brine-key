import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { initSimulation, NEUTRAL_INPUT, openGroundLayout, TICK_RATE, VEHICLE_SPECS, type Obstacle } from '../../src/sim';
import {
  angleBetween,
  BRAKE,
  disposeSims,
  distance2d,
  driven,
  headingChange,
  headingOf,
  hold,
  last,
  newSim,
  THROTTLE,
} from './helpers';

const SECOND = TICK_RATE;
const HATCHBACK = VEHICLE_SPECS.hatchback;

beforeAll(async () => {
  await initSimulation();
});

afterEach(disposeSims);

function withWall(half: number, wall: Pick<Obstacle, 'centre' | 'halfExtents'>) {
  return { ...openGroundLayout(half), obstacles: [{ kind: 'wall' as const, yaw: 0, ...wall }] };
}

describe('arcade driving', () => {
  it('drives off after sitting still for a long time (a resting car must wake for its driver)', () => {
    // Found by a bot run: a car at rest falls asleep in the physics engine, and wheel forces alone
    // never woke it, so she could sit forever in a working car.
    const sim = newSim({ layout: withWall(200, { centre: { x: 0, y: 1, z: 25 }, halfExtents: { x: 20, y: 1, z: 0.5 } }) });
    hold(sim, NEUTRAL_INPUT, SECOND);
    hold(sim, { ...NEUTRAL_INPUT, throttle: 0.4 }, 6 * SECOND);
    hold(sim, NEUTRAL_INPUT, 10 * SECOND);
    const after = last(hold(sim, { ...NEUTRAL_INPUT, brake: 1 }, 2 * SECOND));
    expect(driven(after).speed).toBeLessThan(-1);
  });

  it('settles on its wheels and stays put without input', () => {
    const sim = newSim();
    const settled = last(hold(sim, NEUTRAL_INPUT, 2 * SECOND));
    const later = last(hold(sim, NEUTRAL_INPUT, 2 * SECOND));
    expect(driven(later).wheels.every((wheel) => wheel.inContact)).toBe(true);
    expect(distance2d(settled, later)).toBeLessThan(0.05);
    expect(Math.abs(driven(later).speed)).toBeLessThan(0.1);
  });

  it('accelerates under throttle to its top speed and no further', () => {
    const sim = newSim();
    hold(sim, NEUTRAL_INPUT, SECOND);
    const run = hold(sim, THROTTLE, 12 * SECOND);
    const peak = Math.max(...run.map((s) => driven(s).speed));
    expect(driven(last(run)).speed).toBeGreaterThan(HATCHBACK.topSpeed * 0.9);
    expect(peak).toBeLessThan(HATCHBACK.topSpeed * 1.05);
  });

  it('reaches highway speed within a few seconds, so chases start quickly', () => {
    const sim = newSim();
    hold(sim, NEUTRAL_INPUT, SECOND);
    expect(driven(last(hold(sim, THROTTLE, 4 * SECOND))).speed).toBeGreaterThan(20);
  });

  it('turns right on positive steer and left on negative steer, from the driver\'s point of view', () => {
    const turnWith = (steer: number) => {
      const sim = newSim();
      hold(sim, NEUTRAL_INPUT, SECOND);
      const entry = last(hold(sim, THROTTLE, 2 * SECOND));
      const exit = last(hold(sim, { ...THROTTLE, steer }, SECOND));
      return { change: headingChange(headingOf(entry), headingOf(exit)), x: driven(exit).position.x };
    };
    // Facing +z with +y up, the driver's right is -x: a right turn lowers the heading.
    const right = turnWith(1);
    const left = turnWith(-1);
    expect(right.change).toBeLessThan(-0.2);
    expect(right.x).toBeLessThan(-1);
    expect(left.change).toBeGreaterThan(0.2);
    expect(left.x).toBeGreaterThan(1);
  });

  it('turns when steering at speed', () => {
    const sim = newSim();
    hold(sim, NEUTRAL_INPUT, SECOND);
    const straight = last(hold(sim, THROTTLE, 2 * SECOND));
    const turned = last(hold(sim, { ...THROTTLE, steer: 1 }, 2 * SECOND));
    expect(angleBetween(headingOf(straight), headingOf(turned))).toBeGreaterThan(Math.PI / 4);
  });

  it('brakes to a stop from speed in a short distance', () => {
    const sim = newSim();
    hold(sim, NEUTRAL_INPUT, SECOND);
    const fast = last(hold(sim, THROTTLE, 4 * SECOND));
    const braking = hold(sim, BRAKE, 4 * SECOND);
    // Holding brake after stopping reverses, so measure at the moment the car first stops.
    const stopped = braking.find((s) => Math.abs(driven(s).speed) < 0.5);
    expect(stopped).toBeDefined();
    expect(distance2d(fast, stopped!)).toBeLessThan(45);
  });

  it('reverses when brake is held from a standstill', () => {
    const sim = newSim();
    hold(sim, NEUTRAL_INPUT, SECOND);
    expect(driven(last(hold(sim, BRAKE, 2 * SECOND))).speed).toBeLessThan(-1);
  });

  it('drifts on a handbrake turn, rotating faster than a normal turn', () => {
    const yawAfterTurn = (handbrake: boolean): { yaw: number; drifted: boolean } => {
      const sim = newSim();
      hold(sim, NEUTRAL_INPUT, SECOND);
      const entry = last(hold(sim, THROTTLE, 3 * SECOND));
      const turn = hold(sim, { ...THROTTLE, steer: 1, handbrake }, Math.round(0.8 * SECOND));
      return {
        yaw: angleBetween(headingOf(entry), headingOf(last(turn))),
        drifted: turn.some((s) => driven(s).drifting),
      };
    };
    const grip = yawAfterTurn(false);
    const drift = yawAfterTurn(true);
    expect(drift.drifted).toBe(true);
    expect(grip.drifted).toBe(false);
    expect(drift.yaw).toBeGreaterThan(grip.yaw * 1.2);
  });

  it('stops against a solid obstacle instead of passing through it', () => {
    const wallZ = 40;
    const wallHalfDepth = 1;
    const sim = newSim({
      layout: withWall(200, { centre: { x: 0, y: 2, z: wallZ }, halfExtents: { x: 30, y: 2, z: wallHalfDepth } }),
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    const run = hold(sim, THROTTLE, 8 * SECOND);
    const nose = Math.max(...run.map((s) => driven(s).position.z)) + HATCHBACK.halfExtents.z;
    expect(nose).toBeLessThanOrEqual(wallZ - wallHalfDepth + 0.3);
    expect(driven(last(run)).speed).toBeLessThan(5);
  });

  it('does not tunnel through a thin wall at top speed', () => {
    const wallZ = 400;
    const sim = newSim({
      layout: withWall(600, { centre: { x: 0, y: 2, z: wallZ }, halfExtents: { x: 40, y: 2, z: 0.1 } }),
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    const run = hold(sim, THROTTLE, 16 * SECOND);
    expect(Math.max(...run.map((s) => driven(s).speed))).toBeGreaterThan(HATCHBACK.topSpeed * 0.9);
    expect(Math.max(...run.map((s) => driven(s).position.z))).toBeLessThan(wallZ);
  });
});
