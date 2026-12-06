import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createSimulation,
  initSimulation,
  newSave,
  NEUTRAL_INPUT,
  TICK_RATE,
  type PlayerInput,
  type Snapshot,
} from '../../src/sim';

const THROTTLE: PlayerInput = { ...NEUTRAL_INPUT, throttle: 1 };

function run(seed: number, inputs: readonly PlayerInput[]): Snapshot[] {
  const sim = createSimulation({ seed, save: newSave() });
  const snapshots = inputs.map((input) => {
    sim.tick(input);
    return sim.snapshot();
  });
  sim.dispose();
  return snapshots;
}

function scriptedInputs(ticks: number): PlayerInput[] {
  return Array.from({ length: ticks }, (_, i) => ({
    ...NEUTRAL_INPUT,
    throttle: i % 90 < 60 ? 1 : 0,
    brake: i % 90 >= 75 ? 1 : 0,
    steer: Math.sin(i / 20),
  }));
}

beforeAll(async () => {
  await initSimulation();
});

describe('simulation facade', () => {
  it('produces identical snapshots for the same seed and inputs', () => {
    const inputs = scriptedInputs(600);
    expect(run(42, inputs)).toEqual(run(42, inputs));
  });

  it('produces a different world for a different seed', () => {
    const [a] = run(1, [NEUTRAL_INPUT]);
    const [b] = run(2, [NEUTRAL_INPUT]);
    expect(a?.protagonist.position).not.toEqual(b?.protagonist.position);
  });

  it('advances the tick count and the Night clock by one fixed step per tick', () => {
    const sim = createSimulation({ seed: 7, save: newSave() });
    expect(sim.snapshot().tick).toBe(0);
    expect(sim.snapshot().nightProgress).toBe(0);

    for (let i = 0; i < TICK_RATE; i++) sim.tick(NEUTRAL_INPUT);

    const snap = sim.snapshot();
    expect(snap.tick).toBe(TICK_RATE);
    expect(snap.elapsedSeconds).toBeCloseTo(1, 10);
    expect(snap.nightProgress).toBeGreaterThan(0);
    expect(snap.nightProgress).toBeLessThan(1);
  });

  it('starts the Night on the Night number held in the save', () => {
    const sim = createSimulation({ seed: 7, save: { ...newSave(), night: 3 } });
    expect(sim.snapshot().night).toBe(3);
  });

  it('returns snapshots that later ticks cannot change', () => {
    const sim = createSimulation({ seed: 9, save: newSave() });
    sim.tick(THROTTLE);
    const before = sim.snapshot();
    const frozenPosition = { ...before.protagonist.position };
    for (let i = 0; i < 30; i++) sim.tick(THROTTLE);
    expect(before.protagonist.position).toEqual(frozenPosition);
    expect(Object.isFrozen(before)).toBe(true);
    expect(Object.isFrozen(before.vehicles[0]?.wheels[0])).toBe(true);
  });

  it('clamps out-of-range and non-finite input instead of corrupting the world', () => {
    const wild = run(3, [{ ...NEUTRAL_INPUT, throttle: 50, steer: Number.NaN }]);
    const sane = run(3, [{ ...NEUTRAL_INPUT, throttle: 1, steer: 0 }]);
    expect(wild).toEqual(sane);
  });

  it('drains Incidents once and hands back an empty list when nothing happened', () => {
    const sim = createSimulation({ seed: 1, save: newSave() });
    sim.tick(NEUTRAL_INPUT);
    expect(sim.drainIncidents()).toEqual([]);
    expect(sim.drainIncidents()).toEqual([]);
  });

  it('ends the Night with an updated save and leaves the original save untouched', () => {
    const save = newSave();
    const sim = createSimulation({ seed: 1, save });
    sim.tick(NEUTRAL_INPUT);
    const result = sim.endNight();
    expect(result.save.night).toBe(save.night + 1);
    expect(save.night).toBe(1);
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('hands back any Incidents not yet drained when the Night ends, so none are lost', () => {
    const sim = createSimulation({ seed: 1, save: newSave() });
    sim.tick(NEUTRAL_INPUT);
    expect(sim.endNight().incidents).toEqual([]);
  });

  it('refuses every operation except snapshot once the Night has ended', () => {
    const sim = createSimulation({ seed: 1, save: newSave() });
    sim.endNight();
    expect(() => sim.tick(NEUTRAL_INPUT)).toThrow(/ended/);
    expect(() => sim.drainIncidents()).toThrow(/ended/);
    expect(() => sim.endNight()).toThrow(/ended/);
    expect(sim.snapshot().tick).toBe(0);
  });

  it('is unaffected by the caller mutating the save after creation', () => {
    const save = { ...newSave() };
    const sim = createSimulation({ seed: 1, save });
    (save as { night: number }).night = 99;
    expect(sim.snapshot().night).toBe(1);
    expect(sim.endNight().save.night).toBe(2);
  });

  it('can be disposed at any point, after which it refuses further use', () => {
    const sim = createSimulation({ seed: 1, save: newSave() });
    sim.tick(NEUTRAL_INPUT);
    sim.dispose();
    sim.dispose();
    expect(() => sim.tick(NEUTRAL_INPUT)).toThrow(/ended/);
    expect(() => sim.endNight()).toThrow(/ended/);
    expect(sim.snapshot().tick).toBe(1);
  });

  it('can be disposed after the Night ends without error', () => {
    const sim = createSimulation({ seed: 1, save: newSave() });
    sim.endNight();
    expect(() => sim.dispose()).not.toThrow();
  });

  it('refuses to start before the physics engine is loaded', async () => {
    vi.resetModules();
    const fresh = await import('../../src/sim');
    expect(() => fresh.createSimulation({ seed: 1, save: fresh.newSave() })).toThrow(/initSimulation/);
  });

  it('rejects a seed or save it cannot trust', () => {
    expect(() => createSimulation({ seed: Number.NaN, save: newSave() })).toThrow(/seed/);
    expect(() => createSimulation({ seed: 1, save: { ...newSave(), night: 0 } })).toThrow(/night/);
    expect(() => createSimulation({ seed: 1, save: { ...newSave(), night: 1.5 } })).toThrow(/night/);
    expect(() => createSimulation({ seed: 1, save: { ...newSave(), money: Infinity } })).toThrow(/money/);
    const futureSave = { ...newSave(), version: 99 } as unknown as ReturnType<typeof newSave>;
    expect(() => createSimulation({ seed: 1, save: futureSave })).toThrow(/version/);
  });
});

describe('simulation facade on Brine Key', () => {
  it('reports which District the Protagonist is in', () => {
    const marina = createSimulation({
      seed: 1,
      save: newSave(),
      spawn: { position: { x: -470, z: 0 }, heading: 0 },
    });
    marina.tick(NEUTRAL_INPUT);
    expect(marina.snapshot().district).toBe('marina');
    marina.dispose();

    const strip = createSimulation({ seed: 1, save: newSave(), spawn: { position: { x: 0, z: 0 }, heading: 0 } });
    strip.tick(NEUTRAL_INPUT);
    expect(strip.snapshot().district).toBe('motel-strip');
    strip.dispose();
  });

  it('starts every Night on a road of Brine Key by default', () => {
    const sim = createSimulation({ seed: 77, save: newSave() });
    sim.tick(NEUTRAL_INPUT);
    expect(sim.snapshot().district).not.toBeNull();
    sim.dispose();
  });
});
