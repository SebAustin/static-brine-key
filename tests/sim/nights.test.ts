import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  brineKey,
  buyUpgrade,
  DEBT_TOTAL,
  initSimulation,
  NEUTRAL_INPUT,
  newSave,
  nightLayout,
  openGroundLayout,
  parseSave,
  repay,
  settle,
  unlocksFor,
  type Save,
} from '../../src/sim';
import { disposeSims, driven, driveTo, hold, last, newSim, THROTTLE, BRAKE } from './helpers';
import { acceptGetaway, collectCrew, GETAWAY, getawayStreet, SECOND } from './scenarios';

beforeAll(async () => {
  await initSimulation();
});
afterEach(disposeSims);

/** Play a Night to its end (skipping the hours: the save only depends on what she did). */
function dawnOf(save: Save): Save {
  const sim = newSim({ save });
  hold(sim, NEUTRAL_INPUT, 2);
  return sim.endNight().save;
}

describe('The Debt', () => {
  it('starts at the full amount, with five Nights to repay it, on the HUD', () => {
    const s = newSim({ layout: undefined }).snapshot();
    expect(s.debt).toBe(DEBT_TOTAL);
    expect(s.nightsLeft).toBe(5);
    expect(s.freeNight).toBe(false);
  });

  it('repaid before Night 5 ends: the success ending, then Free Nights with no deadline', () => {
    const after = settle(repay(dawnOf({ ...newSave(), night: 3, money: DEBT_TOTAL + 400 }), Infinity));
    expect(after).toMatchObject({ ending: 'repaid', debt: 0, money: 400, night: 4 });
    const free = newSim({ save: after, layout: undefined }).snapshot();
    expect(free.freeNight).toBe(true);
    expect(free.nightsLeft).toBe(0);
    expect(free.closedDistricts).toEqual([]);
  });

  it('repaid on the dawn of Night 5 still counts', () => {
    const after = settle(repay(dawnOf({ ...newSave(), night: 5, money: DEBT_TOTAL }), DEBT_TOTAL));
    expect(after.ending).toBe('repaid');
  });

  it('still owed when Night 5 ends: the failure ending', () => {
    const after = settle(repay(dawnOf({ ...newSave(), night: 5, money: 1200 }), 1200));
    expect(after).toMatchObject({ ending: 'failed', debt: DEBT_TOTAL - 1200, night: 6 });
  });

  it('owed after an earlier Night is no ending yet; part payments count down', () => {
    const after = settle(repay(dawnOf({ ...newSave(), night: 2, money: 2500 }), 2000));
    expect(after).toMatchObject({ ending: null, debt: DEBT_TOTAL - 2000, money: 500, night: 3 });
  });

  it('never takes more than she has or owes', () => {
    expect(repay({ ...newSave(), money: 300 }, 5000)).toMatchObject({ money: 0, debt: DEBT_TOTAL - 300 });
    expect(repay({ ...newSave(), money: 9000, debt: 100 }, 5000)).toMatchObject({ money: 8900, debt: 0, ending: 'repaid' });
  });
});

describe('saves', () => {
  it('round-trip through JSON (as in browser storage)', () => {
    const save = buyUpgrade(repay(dawnOf({ ...newSave(), night: 2, money: 4000 }), 1000), 'armour');
    expect(parseSave(JSON.parse(JSON.stringify(save)))).toEqual(save);
  });

  it('upgrade an old version 1 save, and reject anything corrupt', () => {
    expect(parseSave({ version: 1, night: 3, money: 750 })).toEqual({ ...newSave(), night: 3, money: 750 });
    expect(parseSave(null)).toBeNull();
    expect(parseSave({ version: 2, night: -1 })).toBeNull();
    expect(parseSave({ ...newSave(), debt: -5 })).toBeNull();
    expect(parseSave({ ...newSave(), upgrades: { engine: 'yes' } })).toBeNull();
    // Nothing owed but the story still open, or negative money: tampered.
    expect(parseSave({ ...newSave(), debt: 0 })).toBeNull();
    expect(parseSave({ ...newSave(), money: -50 })).toBeNull();
    // A v1 save from past the deadline keeps a last chance rather than failing outright.
    expect(parseSave({ version: 1, night: 9, money: 0 })?.night).toBe(5);
  });
});

describe('Night summary', () => {
  it('counts money earned, Jobs done and peak Heat', () => {
    const sim = getawayStreet({ money: 100 });
    acceptGetaway(sim);
    collectCrew(sim);
    driveTo(sim, GETAWAY.dropOff.x, GETAWAY.dropOff.z);
    for (let i = 0; i < 60 * SECOND && sim.snapshot().job; i++) sim.tick(NEUTRAL_INPUT);
    expect(sim.snapshot().stats).toEqual({ moneyEarned: 700, jobsCompleted: 1, jobsFailed: 0, peakHeat: 40, arrests: 0 });
  });
});

describe('the island opening up', () => {
  it('opens a District or Job type each of the first Nights', () => {
    expect(unlocksFor(1)).toEqual({ districts: ['motel-strip'], jobs: ['getaway'] });
    expect(unlocksFor(2)).toEqual({ districts: ['motel-strip', 'marina'], jobs: ['getaway', 'snatch'] });
    expect(unlocksFor(3).jobs).toEqual(['getaway', 'snatch', 'tail']);
    expect(unlocksFor(4).districts).toHaveLength(4);
    expect(unlocksFor(9)).toEqual(unlocksFor(4));
  });

  it('on Night 1, offers only Getaways, only in the Motel Strip, and barricades the rest', () => {
    const s = newSim({ layout: undefined, seed: 4 }).snapshot();
    expect(s.closedDistricts).toEqual(expect.arrayContaining(['marina', 'causeway', 'backroads']));
    expect(s.district).toBe('motel-strip');
    expect(s.jobOffers.length).toBeGreaterThan(0);
    s.jobOffers.forEach((o) => {
      expect(o.kind).toBe('getaway');
      expect(o.district).toBe('motel-strip');
    });
    const tonight = nightLayout(brineKey(), unlocksFor(1));
    expect(tonight.obstacles.filter((o) => o.kind === 'barrier').length).toBeGreaterThan(3);
    expect(nightLayout(brineKey(), unlocksFor(4)).obstacles.some((o) => o.kind === 'barrier')).toBe(false);
    // Handing a Night's layout back in (as the game does) never barricades twice.
    expect(nightLayout(tonight, unlocksFor(1))).toBe(tonight);
    // Every drivable piece runs forward along its road, never past its ends.
    tonight.drivableRoads!.forEach((piece) => {
      const road = brineKey().roads.find((r) => Math.abs((piece.from.x - r.from.x) * (r.to.z - r.from.z) - (piece.from.z - r.from.z) * (r.to.x - r.from.x)) < 1e-6 && r.width === piece.width)!;
      const dot = (piece.to.x - piece.from.x) * (road.to.x - road.from.x) + (piece.to.z - piece.from.z) * (road.to.z - road.from.z);
      expect(dot).toBeGreaterThan(0);
    });
  });

  it('stops her car at a barricade', () => {
    const tonight = nightLayout(brineKey(), unlocksFor(1));
    // A barricade on an east–west road, approached from the open side.
    const block = tonight.obstacles.find((o) => o.kind === 'barrier' && Math.abs(Math.cos(o.yaw)) < 0.1)!;
    expect(block).toBeDefined();
    const fromOpen = [-40, 40]
      .map((dx) => ({ x: block.centre.x + dx, z: block.centre.z }))
      .find((p) => !tonight.closedDistricts!.includes(brineDistrict(p.x, p.z)))!;
    const heading = fromOpen.x < block.centre.x ? Math.PI / 2 : -Math.PI / 2;
    const sim = newSim({ layout: undefined, spawn: { position: { x: fromOpen.x, z: block.centre.z - 2.5 * Math.sign(Math.sin(heading)) }, heading }, population: { ambient: false } });
    hold(sim, NEUTRAL_INPUT, SECOND);
    const after = last(hold(sim, THROTTLE, 6 * SECOND));
    const past = (after.protagonist.position.x - block.centre.x) * Math.sign(Math.sin(heading));
    expect(past).toBeLessThan(1);
  });

  it('keeps Night 1 traffic flowing, turning back at the barricades rather than jamming against them', () => {
    const sim = newSim({ layout: undefined, seed: 11, spawn: { position: { x: -200, z: 0 }, heading: Math.PI / 2 } });
    const tonight = nightLayout(brineKey(), unlocksFor(1));
    const faults: string[] = [];
    const seen = new Map<number, { tick: number; x: number; z: number }>();
    for (let t = 0; t < 120 * SECOND; t++) {
      sim.tick(NEUTRAL_INPUT);
      if (t % (10 * SECOND) !== 0) continue;
      const s = sim.snapshot();
      s.vehicles
        .filter((v) => v.driver === 'traffic')
        .forEach((v) => {
          const d = brineDistrict(v.position.x, v.position.z);
          if (tonight.closedDistricts!.includes(d)) faults.push(`car ${v.id} is in the closed ${d}`);
          const before = seen.get(v.id);
          if (!before) seen.set(v.id, { tick: s.tick, x: v.position.x, z: v.position.z });
          else if (Math.hypot(v.position.x - before.x, v.position.z - before.z) > 12) seen.set(v.id, { tick: s.tick, x: v.position.x, z: v.position.z });
          else if (s.tick - before.tick >= 40 * SECOND) faults.push(`car ${v.id} made no progress for 40 s near ${v.position.x.toFixed(0)},${v.position.z.toFixed(0)}`);
        });
    }
    expect([...new Set(faults)]).toEqual([]);
  });
});

describe('upgrades', () => {
  const sprint = (save: Save) => {
    const sim = newSim({ save });
    hold(sim, NEUTRAL_INPUT, SECOND);
    return driven(last(hold(sim, THROTTLE, 5 * SECOND))).speed;
  };

  it('cost money, and a tuned engine makes her car faster', () => {
    const rich = { ...newSave(), money: 2000 };
    const tuned = buyUpgrade(rich, 'engine');
    expect(tuned).toMatchObject({ money: 500, upgrades: { engine: true } });
    expect(buyUpgrade(tuned, 'engine')).toBe(tuned);
    expect(buyUpgrade({ ...newSave(), money: 10 }, 'armour').upgrades.armour).toBe(false);
    expect(sprint(tuned)).toBeGreaterThan(sprint(rich) + 1);
  });

  it('a reinforced frame makes crashes do less damage', () => {
    const crash = (save: Save) => {
      const sim = newSim({
        save,
        layout: { ...openGroundLayout(300), obstacles: [{ kind: 'wall', centre: { x: 0, y: 1, z: 60 }, halfExtents: { x: 20, y: 1, z: 0.5 }, yaw: 0 }] },
      });
      hold(sim, NEUTRAL_INPUT, SECOND);
      hold(sim, THROTTLE, 5 * SECOND);
      return driven(last(hold(sim, BRAKE, SECOND))).damage;
    };
    const plain = crash(newSave());
    const armoured = crash({ ...newSave(), upgrades: { engine: false, armour: true } });
    expect(plain).toBeGreaterThan(0.1);
    expect(armoured).toBeLessThan(plain * 0.8);
  });
});

function brineDistrict(x: number, z: number) {
  const area = brineKey().districts.find(({ area: a }) => x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ);
  return area?.district ?? ('motel-strip' as const);
}

describe('the road along the edge of a closed District', () => {
  it('counts as the open District beside it, so the HUD and the news never name a closed one', async () => {
    const { brineKey, districtAt, nightLayout, unlocksFor } = await import('../../src/sim');
    const whole = brineKey();
    const nightTwo = nightLayout(whole, unlocksFor(2));
    expect(nightTwo.closedDistricts).toContain('causeway');
    // The avenue at x = 260 is the line between the Motel Strip and the Causeway, and it is open.
    [258, 260, 262, 265].forEach((x) => expect(districtAt(nightTwo, x, -300), `x = ${x}`).toBe('motel-strip'));
    // Well inside the closed District it is still the Causeway (the map says where the roadblocks are).
    expect(districtAt(nightTwo, 400, -300)).toBe('causeway');
    // With every District open the line is where it always was.
    expect(districtAt(whole, 258, -300)).toBe('motel-strip');
    expect(districtAt(whole, 262, -300)).toBe('causeway');
    // The border between two closed Districts is still one of them.
    expect(['causeway', 'backroads']).toContain(districtAt(nightTwo, 500, -60));
  });
});

describe('the Jobs on offer', () => {
  beforeAll(async () => {
    const { initSimulation } = await import('../../src/sim');
    await initSimulation();
  });

  it('always include every kind of Job open tonight, whatever the seed', async () => {
    const { createSimulation, newSave } = await import('../../src/sim');
    const open: Record<number, readonly string[]> = { 1: ['getaway'], 2: ['getaway', 'snatch'], 3: ['getaway', 'snatch', 'tail'], 4: ['getaway', 'snatch', 'tail'] };
    for (const [night, kinds] of Object.entries(open)) {
      for (let seed = 1; seed <= 12; seed++) {
        const sim = createSimulation({ seed, save: { ...newSave(), night: Number(night) }, population: { ambient: false } });
        const offered = new Set(sim.snapshot().jobOffers.map((offer) => offer.kind));
        sim.dispose();
        expect([...offered].sort(), `Night ${night}, seed ${seed}`).toEqual([...kinds].sort());
      }
    }
  });
});
