import { describe, expect, it } from 'vitest';
import {
  createSimulation,
  newSave,
  NEUTRAL_INPUT,
  TICK_RATE,
  type PlayerInput,
  type Snapshot,
} from '../../src/sim';

const THROTTLE: PlayerInput = { ...NEUTRAL_INPUT, throttle: 1 };

function run(seed: number, inputs: readonly PlayerInput[]): Snapshot[] {
  const sim = createSimulation({ seed, save: newSave() });
  return inputs.map((input) => {
    sim.tick(input);
    return sim.snapshot();
  });
}

function scriptedInputs(ticks: number): PlayerInput[] {
  return Array.from({ length: ticks }, (_, i) => ({
    ...NEUTRAL_INPUT,
    throttle: i % 90 < 60 ? 1 : 0,
    brake: i % 90 >= 75 ? 1 : 0,
    steer: Math.sin(i / 20),
  }));
}

describe('simulation facade', () => {
  it('produces identical snapshots for the same seed and inputs', () => {
    const inputs = scriptedInputs(600);
    expect(run(42, inputs)).toEqual(run(42, inputs));
  });

  it('produces a different world for a different seed', () => {
    const [a] = run(1, [NEUTRAL_INPUT]);
    const [b] = run(2, [NEUTRAL_INPUT]);
    expect(a?.probe.position).not.toEqual(b?.probe.position);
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

  it('moves the probe forward under throttle and stays put without input', () => {
    const idle = run(5, Array(60).fill(NEUTRAL_INPUT));
    const driven = run(5, Array(60).fill(THROTTLE));
    expect(idle.at(-1)?.probe.position).toEqual(idle[0]?.probe.position);
    expect(driven.at(-1)?.probe.speed).toBeGreaterThan(0);
    expect(driven.at(-1)?.probe.position).not.toEqual(driven[0]?.probe.position);
  });

  it('turns the probe when steering at speed', () => {
    const inputs = [...Array(30).fill(THROTTLE), ...Array(30).fill({ ...THROTTLE, steer: 1 })];
    const snaps = run(5, inputs);
    expect(snaps.at(-1)?.probe.heading).not.toBeCloseTo(snaps[29]?.probe.heading ?? 0, 3);
  });

  it('returns snapshots that later ticks cannot change', () => {
    const sim = createSimulation({ seed: 9, save: newSave() });
    sim.tick(THROTTLE);
    const before = sim.snapshot();
    const frozenPosition = { ...before.probe.position };
    for (let i = 0; i < 30; i++) sim.tick(THROTTLE);
    expect(before.probe.position).toEqual(frozenPosition);
    expect(Object.isFrozen(before)).toBe(true);
    expect(Object.isFrozen(before.probe)).toBe(true);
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

  it('rejects a seed or save it cannot trust', () => {
    expect(() => createSimulation({ seed: Number.NaN, save: newSave() })).toThrow(/seed/);
    expect(() => createSimulation({ seed: 1, save: { ...newSave(), night: 0 } })).toThrow(/night/);
    expect(() => createSimulation({ seed: 1, save: { ...newSave(), night: 1.5 } })).toThrow(/night/);
    expect(() => createSimulation({ seed: 1, save: { ...newSave(), money: Infinity } })).toThrow(/money/);
    const futureSave = { ...newSave(), version: 2 } as unknown as ReturnType<typeof newSave>;
    expect(() => createSimulation({ seed: 1, save: futureSave })).toThrow(/version/);
  });
});
