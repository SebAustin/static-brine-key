import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { initSimulation, NEUTRAL_INPUT, type Snapshot } from '../../src/sim';
import { disposeSims, driven, driveTo, goTo, hold, last, pressInteract } from './helpers';
import { RESPRAY, SECOND, SOUTH, stealVan, WARDROBE } from './scenarios';

beforeAll(async () => {
  await initSimulation();
});
afterEach(disposeSims);

const WITNESS = { x: 7.6, z: 24 };
const fresh = (s: Snapshot) => s.reports.filter((r) => !r.stale);

describe('respray shops', () => {
  it('repaint her vehicle for a fee, so Reports of the old colour go stale and Heat cools at once', () => {
    const sim = stealVan({ money: 1000, population: { pedestrians: [WITNESS] } });
    expect(fresh(sim.snapshot()).length).toBeGreaterThan(0);
    driveTo(sim, RESPRAY.x, RESPRAY.z);
    expect(sim.snapshot().interaction).toMatchObject({ kind: 'respray', available: true });
    const painted = pressInteract(sim);
    expect(driven(painted).colour).not.toBe('white');
    expect(painted.money).toBe(850);
    expect(fresh(painted)).toEqual([]);
    // Well inside the usual 20 s wait, Heat is already gone.
    const later = last(hold(sim, NEUTRAL_INPUT, 12 * SECOND));
    expect(later.heat.value).toBe(0);
  });

  it('cool nothing unless she uses them: the same wait without a respray leaves Heat up', () => {
    const sim = stealVan({ money: 1000, population: { pedestrians: [WITNESS] } });
    driveTo(sim, RESPRAY.x, RESPRAY.z);
    const later = last(hold(sim, NEUTRAL_INPUT, 12 * SECOND));
    expect(later.heat.value).toBeGreaterThan(0);
  });

  it('refuse to work while the police are watching', () => {
    const sim = stealVan({
      money: 1000,
      population: { pedestrians: [WITNESS], police: [{ position: { x: 3, z: 150 }, heading: SOUTH }] },
    });
    const at = driveTo(sim, RESPRAY.x, RESPRAY.z);
    expect(at.heat.status).toBe('pursued');
    expect(at.interaction).toMatchObject({ kind: 'respray', available: false, reason: 'watched' });
    const tried = pressInteract(sim);
    expect(tried.vehicles.find((v) => v.type === 'van')?.colour).toBe('white');
    expect(tried.money).toBe(1000);
  });

  it('refuse to work without the money', () => {
    const sim = stealVan({ money: 100, population: { pedestrians: [WITNESS] } });
    driveTo(sim, RESPRAY.x, RESPRAY.z);
    expect(sim.snapshot().interaction).toMatchObject({ kind: 'respray', available: false, reason: 'money' });
    // A refused respray does not swallow the button: she gets out instead, leaving the van white.
    const out = pressInteract(sim);
    expect(out.protagonist.mode).toBe('on-foot');
    expect(out.vehicles.find((v) => v.type === 'van')?.colour).toBe('white');
    expect(out.money).toBe(100);
  });
});

describe('wardrobe stashes', () => {
  it('change her clothes for a small fee, so on-foot Reports go stale', () => {
    const sim = stealVan({ money: 100, population: { pedestrians: [WITNESS] } });
    const outfitReports = (s: Snapshot) => s.reports.filter((r) => r.outfit !== null);
    expect(outfitReports(sim.snapshot()).length).toBeGreaterThan(0);
    pressInteract(sim);
    const onFoot = sim.snapshot();
    expect(fresh(onFoot).length).toBeGreaterThan(0);
    goTo(sim, WARDROBE.x - 1, WARDROBE.z, 0.6);
    expect(sim.snapshot().interaction).toMatchObject({ kind: 'change-clothes', available: true });
    const changed = pressInteract(sim);
    expect(changed.protagonist.outfit).not.toBe('pink-jacket');
    expect(changed.money).toBe(60);
    expect(fresh(changed)).toEqual([]);
  });

  it('refuse a change without the money', () => {
    const sim = stealVan({ money: 20, population: { pedestrians: [WITNESS] } });
    pressInteract(sim);
    goTo(sim, WARDROBE.x - 1, WARDROBE.z, 0.6);
    expect(sim.snapshot().interaction).toMatchObject({ kind: 'change-clothes', available: false, reason: 'money' });
    expect(pressInteract(sim).protagonist.outfit).toBe('pink-jacket');
  });

  it('refuse a change in front of the police', () => {
    const sim = stealVan({
      money: 100,
      population: { pedestrians: [WITNESS], police: [{ position: { x: 3, z: 60 }, heading: SOUTH }] },
    });
    pressInteract(sim);
    goTo(sim, WARDROBE.x - 1, WARDROBE.z, 0.6);
    const at = sim.snapshot();
    expect(at.interaction).toMatchObject({ kind: 'change-clothes', available: false, reason: 'watched' });
    expect(pressInteract(sim).protagonist.outfit).toBe('pink-jacket');
  });

  it('only offer a change on foot, close to the stash', () => {
    const sim = stealVan();
    expect(sim.snapshot().interaction?.kind).not.toBe('change-clothes');
  });
});

describe('stale Reports', () => {
  it('come back to life if she gets back into the vehicle they describe', () => {
    const sim = stealVan({ money: 100, population: { pedestrians: [WITNESS] } });
    pressInteract(sim);
    goTo(sim, WARDROBE.x - 1, WARDROBE.z, 0.6);
    pressInteract(sim);
    expect(fresh(sim.snapshot())).toEqual([]);
    goTo(sim, 4.2, 20, 0.8);
    const back = pressInteract(sim);
    expect(driven(back).colour).toBe('white');
    expect(fresh(back).length).toBeGreaterThan(0);
  });
});
