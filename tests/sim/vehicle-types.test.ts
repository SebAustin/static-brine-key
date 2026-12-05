import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  initSimulation,
  NEUTRAL_INPUT,
  openGroundLayout,
  TICK_RATE,
  VEHICLE_SPECS,
  VEHICLE_TYPES,
  type VehicleType,
} from '../../src/sim';
import { angleBetween, disposeSims, driven, headingOf, hold, last, newSim, THROTTLE } from './helpers';

const SECOND = TICK_RATE;

beforeAll(async () => {
  await initSimulation();
});
afterEach(disposeSims);

function drive(type: VehicleType) {
  const sim = newSim({ startingVehicle: { type, colour: 'red' } });
  hold(sim, NEUTRAL_INPUT, SECOND);
  return sim;
}

describe('vehicle types', () => {
  it('offers four distinct vehicles', () => {
    expect(VEHICLE_TYPES).toEqual(['hatchback', 'muscle', 'van', 'scooter']);
    const values = (pick: (t: VehicleType) => number) => new Set(VEHICLE_TYPES.map(pick)).size;
    expect(values((t) => VEHICLE_SPECS[t].topSpeed)).toBe(4);
    expect(values((t) => VEHICLE_SPECS[t].engineForce / VEHICLE_SPECS[t].mass)).toBe(4);
    expect(values((t) => VEHICLE_SPECS[t].rearGrip)).toBe(4);
  });

  it('gives each type the top speed its spec promises, fastest to slowest', () => {
    const tops = VEHICLE_TYPES.map((type) => {
      const run = hold(drive(type), THROTTLE, 18 * SECOND);
      return { type, top: Math.max(...run.map((s) => driven(s).speed)) };
    });
    tops.forEach(({ type, top }) => {
      expect(top, type).toBeGreaterThan(VEHICLE_SPECS[type].topSpeed * 0.85);
      expect(top, type).toBeLessThan(VEHICLE_SPECS[type].topSpeed * 1.05);
    });
    const order = [...tops].sort((a, b) => b.top - a.top).map((t) => t.type);
    expect(order).toEqual(['muscle', 'hatchback', 'scooter', 'van']);
  });

  it('makes the muscle car quicker off the line than the van', () => {
    const after = (type: VehicleType) => driven(last(hold(drive(type), THROTTLE, 3 * SECOND))).speed;
    expect(after('muscle')).toBeGreaterThan(after('van') * 1.3);
  });

  it('lets the scooter turn tighter than the van at the same speed', () => {
    const turn = (type: VehicleType) => {
      const sim = drive(type);
      // Bring both to the same modest speed first.
      for (let i = 0; i < 20 * SECOND && driven(sim.snapshot()).speed < 12; i++) sim.tick(THROTTLE);
      const entry = sim.snapshot();
      const exit = last(hold(sim, { ...NEUTRAL_INPUT, throttle: 0.4, steer: 1 }, SECOND));
      return angleBetween(headingOf(entry), headingOf(exit));
    };
    expect(turn('scooter')).toBeGreaterThan(turn('van'));
  });
});

describe('damage', () => {
  const wallAhead = (z: number) => ({
    ...openGroundLayout(400),
    obstacles: [{ kind: 'wall' as const, centre: { x: 0, y: 2, z }, halfExtents: { x: 40, y: 2, z: 1 }, yaw: 0 }],
  });

  it('does not count settling onto its suspension at the start as a crash, for any type', () => {
    VEHICLE_TYPES.forEach((type) => {
      const sim = newSim({ startingVehicle: { type, colour: 'red' } });
      hold(sim, NEUTRAL_INPUT, 3 * SECOND);
      expect(driven(sim.snapshot()).damage, type).toBe(0);
    });
  });

  it('takes no damage from ordinary driving and braking', () => {
    const sim = drive('hatchback');
    hold(sim, THROTTLE, 4 * SECOND);
    hold(sim, { ...NEUTRAL_INPUT, brake: 1 }, 3 * SECOND);
    hold(sim, { ...THROTTLE, steer: 1, handbrake: true }, SECOND);
    expect(driven(sim.snapshot()).damage).toBe(0);
  });

  it('takes heavy damage from a fast crash', () => {
    const sim = newSim({ layout: wallAhead(80) });
    hold(sim, NEUTRAL_INPUT, SECOND);
    hold(sim, THROTTLE, 6 * SECOND);
    expect(driven(sim.snapshot()).damage).toBeGreaterThan(0.3);
  });

  it('stalls once wrecked, and can no longer drive', () => {
    const sim = newSim({ layout: wallAhead(25) });
    hold(sim, NEUTRAL_INPUT, SECOND);
    // Ram the wall, back off, ram again until wrecked.
    for (let i = 0; i < 12 && !driven(sim.snapshot()).stalled; i++) {
      hold(sim, { ...NEUTRAL_INPUT, brake: 1 }, 3 * SECOND);
      hold(sim, THROTTLE, 3 * SECOND);
    }
    const wrecked = driven(sim.snapshot());
    expect(wrecked.stalled).toBe(true);
    expect(wrecked.damage).toBe(1);
    hold(sim, { ...NEUTRAL_INPUT, brake: 1 }, SECOND);
    const start = sim.snapshot();
    const after = last(hold(sim, THROTTLE, 3 * SECOND));
    expect(Math.abs(driven(after).position.z - driven(start).position.z)).toBeLessThan(1);
  });
});
