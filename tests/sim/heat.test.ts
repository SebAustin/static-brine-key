import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { initSimulation, NEUTRAL_INPUT, newSave, TICK_RATE, type Snapshot } from '../../src/sim';
import { disposeSims, driven, FULL_ISLAND, goTo, hold, last, newSim, pressInteract, THROTTLE } from './helpers';
import { KERB, NORTH, SECOND, SOUTH, stealVan, street } from './scenarios';

beforeAll(async () => {
  await initSimulation();
});
afterEach(disposeSims);

const WITNESS = { x: 7.6, z: 24 };
const pursuing = (s: Snapshot) => s.police.some((p) => p.mode === 'pursue');

describe('Heat', () => {
  it('starts cold, and rises when a crime is witnessed', () => {
    const quiet = newSim({ layout: street(), population: { ambient: false } });
    expect(quiet.snapshot().heat).toMatchObject({ value: 0, level: 0 });
    const sim = stealVan({ population: { pedestrians: [WITNESS] } });
    expect(sim.snapshot().heat.level).toBeGreaterThan(0);
  });

  it('can start a Night at peak Heat, alerted where she starts (for measuring and filming)', () => {
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: -3, z: 0 }, heading: NORTH },
      startingHeat: 100,
      population: { ambient: false, police: [{ position: { x: 3, z: 140 }, heading: SOUTH }] },
    });
    expect(sim.snapshot().heat).toMatchObject({ value: 100, level: 5 });
    // The police respond as to an alarm: they leave patrol for where she was last seen.
    const later = last(hold(sim, NEUTRAL_INPUT, 3 * SECOND));
    expect(later.police.every((p) => p.mode !== 'patrol')).toBe(true);
    // Out-of-range values are clamped, and the default is a cold start.
    expect(newSim({ layout: street(), startingHeat: 500, population: { ambient: false } }).snapshot().heat.value).toBe(100);
    expect(newSim({ layout: street(), startingHeat: -5, population: { ambient: false } }).snapshot().heat.value).toBe(0);
  });

  it('stays cold for an unwitnessed crime', () => {
    const sim = stealVan();
    expect(sim.snapshot().heat.value).toBe(0);
  });

  it('cools back to zero once she has been out of police sight long enough', () => {
    const sim = stealVan({ population: { pedestrians: [WITNESS] } });
    expect(sim.snapshot().heat.value).toBeGreaterThan(0);
    const cooled = last(hold(sim, NEUTRAL_INPUT, 40 * SECOND));
    expect(cooled.heat).toMatchObject({ value: 0, level: 0 });
  });
});

describe('police', () => {
  it('patrol without chasing anyone when nothing has happened', () => {
    const sim = newSim({
      layout: street(),
      spawn: { position: { x: -3, z: 0 }, heading: NORTH },
      population: { ambient: false, police: [{ position: { x: 3, z: 140 }, heading: SOUTH }] },
    });
    const run = hold(sim, { ...NEUTRAL_INPUT, throttle: 0.5 }, 10 * SECOND);
    expect(run.some(pursuing)).toBe(false);
    expect(last(run).heat.value).toBe(0);
  });

  it('chase her on sight when she drives a vehicle matching a Report', () => {
    const sim = stealVan({
      population: { pedestrians: [WITNESS], police: [{ position: { x: 3, z: 160 }, heading: SOUTH }] },
    });
    const run = hold(sim, { ...NEUTRAL_INPUT, throttle: 0.6 }, 10 * SECOND);
    expect(run.some(pursuing)).toBe(true);
  });

  it('leave her alone in a vehicle that matches no Report, even when they can see her and Heat is up', () => {
    // The Reports describe a white van and her pink jacket. The cruiser starts far up the street, so
    // it sees neither the theft nor her walking back; the first it sees of her is her teal hatchback.
    const sim = stealVan({
      population: { pedestrians: [WITNESS], police: [{ position: { x: 3, z: 350 }, heading: SOUTH }] },
    });
    pressInteract(sim);
    goTo(sim, -1, 0, 0.8);
    const own = pressInteract(sim);
    expect(driven(own).colour).toBe('teal');
    expect(own.heat.value).toBeGreaterThan(0);
    const run = hold(sim, { ...NEUTRAL_INPUT, throttle: 0.4 }, 14 * SECOND);
    expect(run.some(pursuing)).toBe(false);
    // She passed within sight of the cruiser.
    const cruiser = (s: Snapshot) => s.vehicles.find((v) => v.owner === 'police')!.position;
    const closest = Math.min(...run.map((s) => Math.hypot(cruiser(s).x - s.protagonist.position.x, cruiser(s).z - s.protagonist.position.z)));
    expect(closest).toBeLessThan(40);
  });

  it('never arrest her while she sits in a vehicle that matches no Report', () => {
    const sim = stealVan({
      money: 1000,
      population: {
        pedestrians: [WITNESS],
        // Far enough away to see neither the theft nor her walk back; they come searching later.
        police: [
          { position: { x: 3, z: 350 }, heading: SOUTH },
          { position: { x: -3, z: -350 }, heading: NORTH },
        ],
      },
    });
    // Straight back into her own teal car, then she waits right where the search is.
    pressInteract(sim);
    goTo(sim, -1, 0, 0.8);
    pressInteract(sim);
    expect(sim.snapshot().protagonist.mode).toBe('driving');
    const run = hold(sim, NEUTRAL_INPUT, 30 * SECOND);
    // The search did reach her...
    expect(run.some((s) => s.vehicles.some((v) => v.owner === 'police' && Math.hypot(v.position.x - s.protagonist.position.x, v.position.z - s.protagonist.position.z) < 40))).toBe(true);
    // ...and left her alone.
    expect(last(run).money).toBe(1000);
    expect(sim.drainIncidents().filter((i) => i.kind === 'arrest')).toEqual([]);
  });

  it('can arrest her even when she has no money, and then leave her be', () => {
    const sim = stealVan({
      money: 0,
      population: {
        pedestrians: [WITNESS],
        police: [
          { position: { x: 3, z: 120 }, heading: SOUTH },
          { position: { x: -3, z: -90 }, heading: NORTH },
        ],
      },
    });
    sim.drainIncidents();
    let arrestedAt = -1;
    for (let i = 0; i < 60 * SECOND && arrestedAt < 0; i++) {
      sim.tick(NEUTRAL_INPUT);
      if (sim.drainIncidents().some((x) => x.kind === 'arrest')) arrestedAt = i;
    }
    expect(arrestedAt, 'never arrested').toBeGreaterThanOrEqual(0);
    expect(sim.snapshot().money).toBe(0);
    // Afterwards the units clear off: no one is left boxing her in, and she is not arrested again.
    const after = hold(sim, NEUTRAL_INPUT, 10 * SECOND);
    const me = last(after).protagonist.position;
    const nearby = last(after).vehicles.filter((v) => v.owner === 'police' && Math.hypot(v.position.x - me.x, v.position.z - me.z) < 20);
    expect(nearby).toEqual([]);
    expect(sim.drainIncidents().filter((x) => x.kind === 'arrest')).toEqual([]);
    expect(Math.max(...after.map((s) => s.arrestProgress))).toBe(0);
  });

  it('cannot arrest her on foot while she is running', () => {
    const sim = stealVan({
      population: { pedestrians: [WITNESS], police: [{ position: { x: 3, z: 60 }, heading: SOUTH }] },
    });
    // She bails out and sprints down the pavement; a single cruiser chases.
    pressInteract(sim);
    const run = hold(sim, { ...NEUTRAL_INPUT, throttle: 1, handbrake: true, steer: 0 }, 12 * SECOND);
    run.forEach((s) => {
      if (s.protagonist.mode === 'on-foot' && s.arrestProgress > 0) {
        const prev = run[run.indexOf(s) - 1];
        if (prev) {
          const moved = Math.hypot(s.protagonist.position.x - prev.protagonist.position.x, s.protagonist.position.z - prev.protagonist.position.z);
          expect(moved * 60, 'boxed while running').toBeLessThan(1.5);
        }
      }
    });
  });

  it('arrest her when they box her in: the fine comes out of her money and Heat resets', () => {
    const sim = stealVan({
      money: 1000,
      population: {
        pedestrians: [WITNESS],
        police: [
          { position: { x: 3, z: 120 }, heading: SOUTH },
          { position: { x: -3, z: -90 }, heading: NORTH },
        ],
      },
    });
    sim.drainIncidents();
    // She sits still in the stolen van until they get her.
    let arrested: Snapshot | undefined;
    for (let i = 0; i < 60 * SECOND && !arrested; i++) {
      sim.tick(NEUTRAL_INPUT);
      if (sim.snapshot().money < 1000) arrested = sim.snapshot();
    }
    expect(arrested, 'never arrested').toBeDefined();
    expect(arrested!.money).toBe(750);
    expect(arrested!.heat.value).toBe(0);
    const incidents = sim.drainIncidents();
    expect(incidents.filter((i) => i.kind === 'arrest')).toHaveLength(1);
    // Police shoving her car is not her ramming them.
    expect(incidents.filter((i) => i.kind === 'ram')).toEqual([]);
  });

  it('bring more units as Heat rises', () => {
    const calm = newSim({ layout: street(), spawn: { position: { x: -3, z: 0 }, heading: NORTH } });
    const before = last(hold(calm, NEUTRAL_INPUT, 20 * SECOND)).police.length;
    const sim = newSim({
      save: { ...newSave() },
      layout: street(),
      spawn: { position: { x: -3, z: 0 }, heading: NORTH },
      population: { pedestrians: [WITNESS, { x: -7.6, z: 10 }, { x: 7.6, z: 5 }] },
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    pressInteract(sim);
    goTo(sim, KERB - 2.2, 20, 0.8);
    pressInteract(sim);
    // She may well be arrested within the window, so look at the peak while she was wanted.
    const run = hold(sim, NEUTRAL_INPUT, 20 * SECOND);
    expect(Math.max(...run.map((s) => s.heat.level))).toBeGreaterThan(0);
    expect(Math.max(...run.map((s) => s.police.length))).toBeGreaterThan(before);
  });
});

describe('police upkeep', () => {
  it('stands down a unit wedged out of her sight, so a chase can always end', () => {
    // Found by a bot run: units stuck far away held their posts for minutes. Here a unit is penned in
    // by walls 150 m up the street, where it can never move, while she waits at the far end.
    const pen = (x: number, z: number, hx: number, hz: number) => ({ kind: 'wall' as const, centre: { x, y: 1.5, z }, halfExtents: { x: hx, y: 1.5, z: hz }, yaw: 0 });
    const sim = newSim({
      layout: street([pen(3, 143, 4, 0.5), pen(3, 157, 4, 0.5), pen(-1.5, 150, 0.5, 8), pen(7.5, 150, 0.5, 8)]),
      spawn: { position: { x: -3, z: 0 }, heading: NORTH },
      population: { police: [{ position: { x: 3, z: 150 }, heading: SOUTH }] },
    });
    hold(sim, NEUTRAL_INPUT, SECOND);
    const penned = sim.snapshot().police[0]!.vehicleId;
    const later = last(hold(sim, NEUTRAL_INPUT, 40 * SECOND));
    expect(later.vehicles.some((v) => v.id === penned)).toBe(false);
  });
});

describe('the Heat display', () => {
  it('is exposed with a level the HUD can draw as shapes', () => {
    const sim = stealVan({ population: { pedestrians: [WITNESS] } });
    const { heat } = sim.snapshot();
    expect(heat.level).toBeGreaterThanOrEqual(1);
    expect(heat.level).toBeLessThanOrEqual(5);
    expect(['cold', 'searching', 'pursued']).toContain(heat.status);
    void driven;
    void THROTTLE;
  });
});

describe('starting Heat (the measuring and filming switch)', () => {
  it('brings a search with nobody to look for: no Report, no chase, no arrest, and Heat cools', () => {
    const sim = newSim({ layout: undefined, save: FULL_ISLAND, seed: 7, startingHeat: 100 });
    const start = sim.snapshot();
    expect(start.heat.level).toBe(5);
    expect(start.reports).toEqual([]);
    const modes = new Set<string>();
    // Forty seconds parked where the alarm was.
    for (let tick = 0; tick < 40 * TICK_RATE; tick++) {
      sim.tick(NEUTRAL_INPUT);
      if (tick % 30 === 0) sim.snapshot().police.forEach((unit) => modes.add(unit.mode));
    }
    const end = sim.snapshot();
    // No Witness described her, so no unit ever recognises her car.
    expect(modes.has('search')).toBe(true);
    expect(modes.has('pursue')).toBe(false);
    expect(end.stats.arrests).toBe(0);
    expect(end.reports).toEqual([]);
    expect(end.heat.level).toBeLessThan(start.heat.level);
  });
});
