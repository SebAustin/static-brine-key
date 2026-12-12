import { Box3, Color } from 'three';
import { describe, expect, it } from 'vitest';
import { brineKey, districtAt, DISTRICTS, OUTFITS, VEHICLE_SPECS, type Obstacle } from '../../src/sim';
import { advancePhase, createCharacter, gaitPose, HEAD_TOP, lookKey, SEATED, strideLength } from '../../src/render/character-rig';
import { codeBuiltSeated } from '../../src/render/people';
import {
  BOAT_ROAD_CLEARANCE,
  boats,
  buildingProps,
  DISTRICT_STYLES,
  distanceToRoad,
  districtProps,
  hash01,
  heroSites,
  OVERHANG_CLEARANCE,
  roadMarkings,
  wallColour,
} from '../../src/render/district-kit';
import { gradeAt } from '../../src/render/palette';
import { lookFor, WARDROBE } from '../../src/render/pedestrian-view';
import { OUTFIT_LOOKS } from '../../src/render/protagonist-model';
import { VEHICLE_DESIGNS } from '../../src/render/vehicle-models';

const brightness = (hex: string): number => {
  const c = new Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
};
const hue = (hex: string): number => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }).h * 360;

describe('the colour grade across a Night', () => {
  it('opens on an orange sunset, sinks to a near-black sky, and closes on a pale dawn', () => {
    const dusk = gradeAt(0);
    const midnight = gradeAt(0.5);
    const dawn = gradeAt(1);
    // Warm haze on the horizon at both ends of the Night, under a bluer sky overhead.
    [dusk, dawn].forEach((grade) => {
      expect(hue(grade.sky)).toBeGreaterThan(10);
      expect(hue(grade.sky)).toBeLessThan(45);
      expect(hue(grade.zenith)).toBeGreaterThan(190);
      expect(hue(grade.zenith)).toBeLessThan(240);
    });
    // At night the sky overhead is nearly black, and the horizon carries the town's warm glow.
    expect(brightness(midnight.zenith)).toBeLessThan(0.02);
    expect(brightness(midnight.sky)).toBeGreaterThan(brightness(midnight.zenith));
    expect(hue(midnight.sky)).toBeLessThan(60);
    expect(brightness(midnight.sky)).toBeLessThan(brightness(dusk.sky) / 3);
    expect(brightness(dawn.sky)).toBeGreaterThan(brightness(midnight.sky) * 4);
  });

  it('keeps the sun and moon above the horizon, as a unit direction', () => {
    for (let p = 0; p <= 1; p += 0.05) {
      const [x, y, z] = gradeAt(p).sunFrom;
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 5);
      expect(y).toBeGreaterThan(0.2);
    }
    // The sun sets in the west and rises in the east.
    expect(gradeAt(0).sunFrom[0]).toBeLessThan(0);
    expect(gradeAt(1).sunFrom[0]).toBeGreaterThan(0);
  });

  it('lights the neon and windows at night and switches them off by day', () => {
    expect(gradeAt(0.5).glow).toBe(1);
    expect(gradeAt(0).glow).toBeLessThan(0.3);
    expect(gradeAt(1).glow).toBeLessThan(0.2);
    expect(gradeAt(0.5).sunIntensity).toBeLessThan(gradeAt(0).sunIntensity);
  });

  it('shifts smoothly: no jump between any two moments a frame apart', () => {
    for (let p = 0; p < 1; p += 0.001) {
      const a = gradeAt(p);
      const b = gradeAt(p + 0.001);
      expect(Math.abs(a.glow - b.glow)).toBeLessThan(0.02);
      expect(Math.abs(brightness(a.sky) - brightness(b.sky))).toBeLessThan(0.02);
    }
  });

  it('copes with a clock outside 0..1', () => {
    expect(gradeAt(-1)).toEqual(gradeAt(0));
    expect(gradeAt(2)).toEqual(gradeAt(1));
    expect(gradeAt(Number.NaN)).toEqual(gradeAt(0));
  });
});

describe('vehicle models', () => {
  it('keep every car within its collision box, nose to tail', () => {
    Object.values(VEHICLE_DESIGNS).forEach((design) => {
      [...design.body, ...design.cabin].forEach(([z, y]) => {
        expect(Math.abs(z)).toBeLessThanOrEqual(1);
        expect(y).toBeGreaterThanOrEqual(-1);
      });
      expect(design.cabinWidth).toBeLessThanOrEqual(1);
      expect(design.roof).toBeCloseTo(Math.max(...design.cabin.map(([, y]) => y)), 5);
    });
  });

  it('give each type its own silhouette', () => {
    const silhouettes = Object.values(VEHICLE_DESIGNS).map((d) => JSON.stringify([d.body, d.cabin]));
    expect(new Set(silhouettes).size).toBe(silhouettes.length);
    // The van is the tallest relative to its body; the muscle car's cabin sits furthest back.
    const cabinCentre = (type: keyof typeof VEHICLE_DESIGNS) => {
      const zs = VEHICLE_DESIGNS[type].cabin.map(([z]) => z);
      return (Math.min(...zs) + Math.max(...zs)) / 2;
    };
    expect(cabinCentre('muscle')).toBeLessThan(cabinCentre('hatchback'));
    expect(VEHICLE_SPECS.van.halfExtents.y * VEHICLE_DESIGNS.van.roof).toBeGreaterThan(
      VEHICLE_SPECS.hatchback.halfExtents.y * VEHICLE_DESIGNS.hatchback.roof,
    );
  });
});

describe('the character rig', () => {
  it('stands still when not moving, walks, then runs with longer strides', () => {
    const still = gaitPose(1.2, 0);
    expect(still.hip).toEqual([0, 0]);
    expect(still.bob).toBe(0);
    const walk = gaitPose(Math.PI / 2, 1.4);
    const run = gaitPose(Math.PI / 2, 5);
    expect(walk.hip[0]).toBeGreaterThan(0.2);
    expect(run.hip[0]).toBeGreaterThan(walk.hip[0]);
    expect(run.lean).toBeGreaterThan(walk.lean);
    expect(run.elbow[0]).toBeGreaterThan(walk.elbow[0]);
    expect(strideLength(5)).toBeGreaterThan(strideLength(1.4));
  });

  it('swings the legs against each other and each arm against its leg', () => {
    for (let phase = 0; phase < Math.PI * 2; phase += 0.3) {
      const pose = gaitPose(phase, 1.6);
      expect(pose.hip[0]).toBeCloseTo(-pose.hip[1], 10);
      expect(Math.sign(pose.shoulder[0])).not.toBe(Math.sign(pose.hip[0]) || 2);
      pose.knee.forEach((knee) => expect(knee).toBeGreaterThanOrEqual(0));
    }
  });

  it('advances one full cycle per stride length covered', () => {
    const speed = 1.4;
    const half = advancePhase(0, strideLength(speed) / 2, speed);
    expect(half).toBeCloseTo(Math.PI, 10);
    expect(advancePhase(0, strideLength(speed), speed)).toBeCloseTo(0, 10);
  });

  it('sits at the wheel with thighs forward and shins down', () => {
    expect(SEATED.hip[0]).toBeGreaterThan(1.2);
    expect(SEATED.knee[0]).toBeGreaterThan(1.2);
    // Baked into one mesh, the seated figure is shorter than the standing one and reaches forward.
    const seated = new Box3().setFromObject(codeBuiltSeated(OUTFIT_LOOKS['pink-jacket']).root);
    const standing = createCharacter(OUTFIT_LOOKS['pink-jacket']);
    standing.pose(gaitPose(0, 0));
    const upright = new Box3().setFromObject(standing.root);
    expect(seated.max.y - seated.min.y).toBeLessThan(upright.max.y - upright.min.y - 0.3);
    expect(seated.max.z).toBeGreaterThan(upright.max.z + 0.2);
    expect(upright.max.y).toBeGreaterThan(HEAD_TOP - 0.01);
  });

  it('swings a leg with a positive hip angle forward, toward the way the figure faces (+z)', () => {
    const figure = createCharacter(OUTFIT_LOOKS['denim-jacket']);
    figure.pose(gaitPose(0, 0));
    const still = new Box3().setFromObject(figure.root);
    figure.pose({ ...gaitPose(0, 0), hip: [0.6, 0.6], knee: [0, 0] });
    const stepping = new Box3().setFromObject(figure.root);
    expect(stepping.max.z).toBeGreaterThan(still.max.z + 0.2);
    expect(stepping.min.z).toBeGreaterThan(still.min.z - 0.05);
  });
});

describe('people', () => {
  it('gives Rosa four outfits that differ in silhouette, not only colour', () => {
    const looks = OUTFITS.map((o) => OUTFIT_LOOKS[o]);
    expect(new Set(looks.map(lookKey)).size).toBe(OUTFITS.length);
    expect(new Set(looks.map((l) => `${l.garment}|${l.hairStyle}`)).size).toBeGreaterThanOrEqual(3);
  });

  it('dresses each pedestrian the same way every time, and the crowd varied', () => {
    expect(lookFor(17)).toEqual(lookFor(17));
    const wardrobe = new Set(Array.from({ length: WARDROBE }, (_, id) => lookKey(lookFor(id))));
    expect(wardrobe.size).toBe(WARDROBE);
    // Ids count up all Night; the looks (and the geometry cached per look) stay within the wardrobe.
    const night = new Set(Array.from({ length: 5000 }, (_, id) => lookKey(lookFor(id))));
    expect(night.size).toBe(WARDROBE);
    expect(lookKey(lookFor(-3))).toBe(lookKey(lookFor(3)));
  });
});

describe('District kits', () => {
  const layout = brineKey();
  const buildings = layout.obstacles.filter((o) => o.kind === 'building');
  const footprintOf = (o: Obstacle) => ({
    minX: o.centre.x - o.halfExtents.x,
    maxX: o.centre.x + o.halfExtents.x,
    minZ: o.centre.z - o.halfExtents.z,
    maxZ: o.centre.z + o.halfExtents.z,
  });

  it('gives each District its own walls, roofs, windows and props', () => {
    const styles = DISTRICTS.map((d) => DISTRICT_STYLES[d]);
    expect(new Set(styles.map((s) => s.walls.join())).size).toBe(4);
    expect(new Set(styles.map((s) => JSON.stringify(s.windows))).size).toBe(4);
    const kinds = DISTRICTS.map((district) => {
      const sample = buildings.filter((b) => districtAt(layout, b.centre.x, b.centre.z) === district).slice(0, 40);
      return new Set(sample.flatMap((b) => buildingProps(district, b).map((p) => p.kind)));
    });
    expect(kinds[0]).toContain('awning');
    expect(kinds[1]).toContain('neon');
    expect(kinds[2]).toContain('tank');
    expect(kinds[3]).toContain('silo');
    // Railed walkways along the Motel Strip's motels; stair houses on flat roofs.
    expect(kinds[1]).toContain('slab');
    expect(kinds[1]).toContain('rail');
    expect(kinds[1]).toContain('roof-house');
    // Each District has its own street level, drawn by the façade shader.
    expect(new Set(styles.map((s) => s.street.kind)).size).toBe(3);
    styles.forEach((s) => expect(s.street.height).toBeGreaterThan(2.2));
  });

  it('hangs every balcony above head height, on its building, with a rail at its outer edge', () => {
    const balconies = buildings.flatMap((b) => {
      const district = districtAt(layout, b.centre.x, b.centre.z);
      const props = district ? buildingProps(district, b) : [];
      return props.filter((p) => p.kind === 'slab').map((slab) => ({ slab, rails: props.filter((p) => p.kind === 'rail'), b }));
    });
    expect(balconies.length).toBeGreaterThan(20);
    balconies.forEach(({ slab, rails, b }) => {
      expect(slab.y - slab.sy / 2).toBeGreaterThan(OVERHANG_CLEARANCE);
      expect(slab.y).toBeLessThan(b.centre.y + b.halfExtents.y);
      // Every floor has a rail standing on it.
      expect(rails.some((rail) => Math.abs(rail.y - rail.sy / 2 - slab.y) < 0.2)).toBe(true);
    });
  });

  it('dresses every building the same way each time', () => {
    const b = buildings[10]!;
    expect(buildingProps('marina', b)).toEqual(buildingProps('marina', b));
    expect(wallColour('marina', b)).toBe(wallColour('marina', b));
    expect(hash01(1, 2)).toBe(hash01(1, 2));
    expect(hash01(1, 2)).toBeGreaterThanOrEqual(0);
    expect(hash01(1, 2)).toBeLessThan(1);
  });

  it('never stands a prop where a car could drive through it', () => {
    // Props have no colliders: each must be on its building's footprint, overhang above head height,
    // or float on the water clear of every road.
    const props = buildings.flatMap((b) => {
      const district = districtAt(layout, b.centre.x, b.centre.z);
      return district ? buildingProps(district, b).map((p) => ({ p, f: footprintOf(b) })) : [];
    });
    props.forEach(({ p, f }) => {
      const onFootprint = p.x >= f.minX - 0.01 && p.x <= f.maxX + 0.01 && p.z >= f.minZ - 0.01 && p.z <= f.maxZ + 0.01;
      // A prop off the footprint must clear the tallest vehicle (the van, about 2.2 m to its roof).
      const bottom = p.kind === 'ridge' ? p.y : p.y - p.sy / 2;
      const extentsInside = p.x - p.sx / 2 >= f.minX - 0.01 && p.x + p.sx / 2 <= f.maxX + 0.01 && p.z - p.sz / 2 >= f.minZ - 0.01 && p.z + p.sz / 2 <= f.maxZ + 0.01;
      expect(
        (onFootprint && (extentsInside || bottom > 0.5)) || bottom > OVERHANG_CLEARANCE,
        `${p.kind} at ${p.x},${p.z}`,
      ).toBe(true);
    });
    boats(layout.water, layout.roads).forEach((boat) => {
      expect(layout.water.some((w) => boat.x > w.minX && boat.x < w.maxX && boat.z > w.minZ && boat.z < w.maxZ)).toBe(true);
      layout.roads.forEach((road) => expect(distanceToRoad(boat.x, boat.z, road)).toBeGreaterThanOrEqual(road.width / 2 + BOAT_ROAD_CLEARANCE));
    });
    expect(districtProps(layout).length).toBeGreaterThan(buildings.length);
  });

  it('puts one hero landmark in each District', () => {
    const sites = heroSites(layout);
    expect(sites.map((s) => s.district).sort()).toEqual([...DISTRICTS].sort());
    sites.forEach((site) => expect(districtAt(layout, site.x, site.z)).toBe(site.district));
    // The water landmarks stand in water; the rooftop ones on the District's tallest roof.
    sites
      .filter((s) => s.y === 0)
      .forEach((s) => expect(layout.water.some((w) => s.x > w.minX && s.x < w.maxX && s.z > w.minZ && s.z < w.maxZ)).toBe(true));
    sites.filter((s) => s.y > 0).forEach((s) => expect(s.y).toBeGreaterThan(5));
  });

  it('paints dashed centre lines on wide roads only, clear of the junctions', () => {
    const marks = roadMarkings(layout.roads);
    expect(marks.length).toBeGreaterThan(500);
    marks.forEach((m) => {
      const road = layout.roads.find((r) => distanceToRoad(m.x, m.z, r) < 0.01 && r.width >= 10 && r.surface !== 'dirt');
      expect(road).toBeDefined();
      expect(Math.hypot(m.x - road!.from.x, m.z - road!.from.z)).toBeGreaterThan(9);
      expect(Math.hypot(m.x - road!.to.x, m.z - road!.to.z)).toBeGreaterThan(9);
    });
    expect(roadMarkings(layout.roads.filter((r) => r.surface === 'dirt'))).toEqual([]);
  });
});
