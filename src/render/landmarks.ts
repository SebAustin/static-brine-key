import { BoxGeometry, ConeGeometry, CylinderGeometry, FrontSide, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, TorusGeometry, type BufferGeometry, type Object3D } from 'three';
import { districtAt, type District, type Rect, type WorldLayout } from '../sim';
import { signPanel, signTexture } from './hero-props';
import { merge, part } from './kit';
import { painted } from './surface';

/**
 * Brine Key's four Landmarks (see GLOSSARY.md): the one structure that gives each District its
 * silhouette at night. Pelican Pier and its lit wheel off the Motel Strip's seawall, the shrimp
 * docks in the Marina's harbour, the refinery flaring across the bay from the Causeway, and the
 * stilt houses in the Backroads marsh.
 *
 * Every Landmark stands on water or beyond the island's edge, where nothing drives or walks, so
 * none of them changes a road, a spawn point or a Job. Their lights are drawn unlit and through
 * the fog, the way a lit thing far off shows on a dark night.
 */
export type LandmarkKind = 'pier' | 'shrimp-docks' | 'refinery' | 'stilt-houses';

export interface LandmarkSite {
  readonly kind: LandmarkKind;
  readonly district: District;
  readonly x: number;
  readonly z: number;
  /** Radians about the vertical: which way the Landmark's own +z points. */
  readonly yaw: number;
  /** The ground it covers, for checking it stays off the land. */
  readonly footprint: Rect;
}

export const PIER_LENGTH = 150;
const PIER_WIDTH = 12;
const DOCK_LENGTH = 56;
/** How far across the bay the refinery stands from the island's edge, to its near side. */
const REFINERY_OFFSHORE = 150;
const REFINERY_SIZE = { x: 230, z: 90 } as const;
/** The stilt houses keep within this of the middle of their pond. */
const STILT_REACH = 30;

const around = (x: number, z: number, halfX: number, halfZ: number): Rect => ({ minX: x - halfX, maxX: x + halfX, minZ: z - halfZ, maxZ: z + halfZ });

/** Where each Landmark stands, worked out from the island alone. */
export function landmarkSites(layout: WorldLayout): LandmarkSite[] {
  const sites: LandmarkSite[] = [];
  const area = (district: District) => layout.districts.find((d) => d.district === district)?.area;
  const ponds = (district: District) => layout.water.filter((w) => districtAt(layout, (w.minX + w.maxX) / 2, (w.minZ + w.maxZ) / 2) === district);
  const { halfZ } = layout.bounds;

  // Pelican Pier runs out to sea from the Motel Strip's south shore, in line with one of its avenues.
  const strip = area('motel-strip');
  if (strip) {
    const x = (strip.minX + strip.maxX) / 2 + 60;
    sites.push({ kind: 'pier', district: 'motel-strip', x, z: halfZ, yaw: 0, footprint: { minX: x - 30, maxX: x + 30, minZ: halfZ, maxZ: halfZ + PIER_LENGTH + 10 } });
  }
  // The refinery stands across the bay, north of the Causeway.
  const causeway = area('causeway');
  if (causeway) {
    const x = (causeway.minX + causeway.maxX) / 2;
    const z = -halfZ - REFINERY_OFFSHORE - REFINERY_SIZE.z / 2;
    sites.push({ kind: 'refinery', district: 'causeway', x, z, yaw: 0, footprint: around(x, z, REFINERY_SIZE.x / 2, REFINERY_SIZE.z / 2) });
  }
  // The shrimp docks reach into the Marina's harbour from its landward (east) side.
  const harbour = ponds('marina')[0];
  if (harbour) {
    const z = Math.min(harbour.maxZ - 30, Math.max(harbour.minZ + 30, 90));
    sites.push({ kind: 'shrimp-docks', district: 'marina', x: harbour.maxX, z, yaw: 0, footprint: { minX: harbour.maxX - DOCK_LENGTH - 8, maxX: harbour.maxX, minZ: z - 26, maxZ: z + 26 } });
  }
  // The stilt houses stand in a marsh pond in the Backroads (the second, if the wind pump has the first).
  const marsh = ponds('backroads');
  const pond = marsh[1] ?? marsh[0];
  if (pond) {
    const x = (pond.minX + pond.maxX) / 2;
    const z = (pond.minZ + pond.maxZ) / 2;
    sites.push({ kind: 'stilt-houses', district: 'backroads', x, z, yaw: 0, footprint: around(x, z, STILT_REACH, STILT_REACH) });
  }
  return sites;
}

export interface Landmark {
  readonly root: Object3D;
  /** `time` seconds into the Night; `glow` 0 (day) to 1 (night). */
  update(time: number, glow: number): void;
}

const box = new BoxGeometry(1, 1, 1);
const post = new CylinderGeometry(0.5, 0.5, 1, 8);
const drum = new CylinderGeometry(0.5, 0.5, 1, 20);
const roof = new ConeGeometry(0.72, 1, 4).rotateY(Math.PI / 4);
const bulb = new IcosahedronGeometry(0.5, 0);
const flame = new ConeGeometry(0.5, 1, 7);

const WARM = '#ffd9a0';
const SODIUM = '#ffa94d';
const RIDE = ['#ff5fa2', '#58e6ff', '#ffe36e', '#ffffff'] as const;

/** Lights as one unlit mesh, coloured per vertex, seen through the fog; `level` sets how bright. */
function lights(parts: readonly BufferGeometry[]): { mesh: Mesh; material: MeshBasicMaterial } {
  const material = new MeshBasicMaterial({ vertexColors: true, fog: false });
  return { mesh: new Mesh(merge(parts), material), material };
}

/** A sign that reads the right way round from in front and from behind: two faces, back to back. */
function readableBothWays(panel: { mesh: Mesh; material: MeshBasicMaterial }): Group {
  panel.material.side = FrontSide;
  panel.material.fog = false;
  const back = new Mesh(panel.mesh.geometry, panel.material);
  back.rotation.y = Math.PI;
  const sign = new Group();
  sign.add(panel.mesh, back);
  return sign;
}

/** How bright a Landmark's lights are: dim by day, full once the lamps are on. */
const lit = (glow: number): number => 0.2 + 1.5 * Math.min(1, Math.max(0, (glow - 0.1) / 0.5));

function pier(): Landmark {
  const root = new Group();
  const deckY = 3;
  const wheelZ = PIER_LENGTH - 28;
  const wheelY = deckY + 25;
  const radius = 21;
  const pilings = Array.from({ length: 10 }, (_, i) => [-1, 1].map((side) => part(post, '#4b3f35', { at: [side * (PIER_WIDTH / 2 - 0.8), deckY / 2 - 1, 8 + i * 15], scale: [0.9, deckY + 2, 0.9] }))).flat();
  root.add(
    new Mesh(
      merge([
        part(box, '#7a6a58', { at: [0, deckY, PIER_LENGTH / 2], scale: [PIER_WIDTH, 0.6, PIER_LENGTH] }),
        ...pilings,
        // The entrance arch, and the arcade halfway out.
        part(box, '#c9c1b2', { at: [-5, deckY + 4, 3], scale: [0.8, 8, 0.8] }),
        part(box, '#c9c1b2', { at: [5, deckY + 4, 3], scale: [0.8, 8, 0.8] }),
        part(box, '#8fb7b3', { at: [0, deckY + 3, 62], scale: [10, 5.4, 16] }),
        part(roof, '#3a3d45', { at: [0, deckY + 7.2, 62], scale: [11, 3, 17] }),
        part(box, '#d98f8a', { at: [-3.4, deckY + 2, 96], scale: [4, 3.4, 5] }),
        part(roof, '#e9e2d0', { at: [-3.4, deckY + 4.6, 96], scale: [4.6, 2, 5.6] }),
        // The wheel's legs: an A-frame either side of the axle.
        ...[-1, 1].flatMap((side) =>
          [-1, 1].map((lean) => part(box, '#c9d1d9', { at: [side * 2.4, deckY + (wheelY - deckY) / 2, wheelZ + lean * 6.2], rotate: [-lean * 0.21, 0, 0], scale: [0.7, wheelY - deckY + 1.5, 0.7] })),
        ),
        // The axle runs through the wheel; a crossbeam in front and behind carries it on the legs.
        part(post, '#4a4e57', { at: [0, wheelY, wheelZ], rotate: [Math.PI / 2, 0, 0], scale: [1.4, 3, 1.4] }),
        part(box, '#4a4e57', { at: [0, wheelY, wheelZ - 1.2], scale: [5.6, 0.7, 0.7] }),
        part(box, '#4a4e57', { at: [0, wheelY, wheelZ + 1.2], scale: [5.6, 0.7, 0.7] }),
      ]),
      painted(),
    ),
  );
  const arch = signPanel(signTexture([{ text: 'PELICAN PIER', colour: '#ffe36e', size: 96 }], 768, 160), '#ffe36e', 11, 2.3);
  const archSign = readableBothWays(arch);
  archSign.position.set(0, deckY + 8.6, 3);

  // The wheel turns as one: rim, spokes, gondolas, and its lights.
  const wheel = new Group();
  wheel.position.set(0, wheelY, wheelZ);
  const cars = 12;
  wheel.add(
    new Mesh(
      merge([
        part(new TorusGeometry(radius, 0.28, 6, 48), '#c9d1d9'),
        part(new TorusGeometry(radius * 0.55, 0.16, 5, 36), '#c9d1d9'),
        ...Array.from({ length: cars }, (_, i) => part(box, '#c9d1d9', { rotate: [0, 0, (i / cars) * Math.PI * 2], scale: [0.2, radius * 2, 0.2] })).slice(0, cars / 2),
        ...Array.from({ length: cars }, (_, i) => {
          const a = (i / cars) * Math.PI * 2;
          return part(box, RIDE[i % 3]!, { at: [Math.cos(a) * radius, Math.sin(a) * radius - 1.2, 0], scale: [2, 1.8, 1.6] });
        }),
      ]),
      painted(),
    ),
  );
  const wheelLights = lights([
    ...Array.from({ length: 36 }, (_, i) => {
      const a = (i / 36) * Math.PI * 2;
      return part(bulb, RIDE[i % RIDE.length]!, { at: [Math.cos(a) * radius, Math.sin(a) * radius, 0.5], scale: [0.9, 0.9, 0.9] });
    }),
    ...Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return [0.3, 0.55, 0.8].map((r) => part(bulb, i % 2 ? RIDE[0] : RIDE[1], { at: [Math.cos(a) * radius * r, Math.sin(a) * radius * r, 0.5], scale: [0.6, 0.6, 0.6] }));
    }).flat(),
  ]);
  wheel.add(wheelLights.mesh);
  // A string of bulbs down each side of the deck.
  const deckLights = lights(
    Array.from({ length: 24 }, (_, i) => [-1, 1].map((side) => part(bulb, WARM, { at: [side * (PIER_WIDTH / 2 - 0.3), deckY + 2.6, 6 + i * 6], scale: [0.45, 0.45, 0.45] }))).flat(),
  );
  root.add(archSign, wheel, deckLights.mesh);
  return {
    root,
    update(time, glow) {
      wheel.rotation.z = time * 0.12;
      const level = lit(glow);
      wheelLights.material.color.setScalar(level);
      deckLights.material.color.setScalar(level * 0.8);
      arch.material.color.setScalar(0.45 + 0.9 * glow);
    },
  };
}

function refinery(): Landmark {
  const root = new Group();
  const towers = [
    { x: -70, z: 6, r: 3.2, h: 58 },
    { x: -52, z: -8, r: 2.4, h: 44 },
    { x: -20, z: 10, r: 3.6, h: 66 },
    { x: 4, z: -4, r: 2.2, h: 40 },
    { x: 30, z: 8, r: 2.8, h: 52 },
  ];
  const stacks = [
    { x: -98, z: -20, h: 74 },
    { x: 58, z: 22, h: 82 },
    { x: 96, z: -10, h: 68 },
  ];
  root.add(
    new Mesh(
      merge([
        part(box, '#4a4b4d', { at: [0, 0.6, 0], scale: [REFINERY_SIZE.x, 1.2, REFINERY_SIZE.z] }),
        // Storage tanks along the front.
        ...[-88, -60, -32, 40, 68, 96].map((x, i) => part(drum, i % 2 ? '#c9c7c0' : '#b3b6b8', { at: [x, 8, 30], scale: [24, 14, 24] })),
        ...towers.flatMap((t) => [
          part(drum, '#9aa1a8', { at: [t.x, t.h / 2 + 1, t.z], scale: [t.r * 2, t.h, t.r * 2] }),
          // Platforms ring each tower.
          ...[0.35, 0.6, 0.85].map((f) => part(drum, '#5d6670', { at: [t.x, t.h * f, t.z], scale: [t.r * 2 + 2.4, 0.5, t.r * 2 + 2.4] })),
        ]),
        // Pipe racks between them.
        part(box, '#6d7378', { at: [-20, 9, 0], scale: [150, 1.2, 3] }),
        part(box, '#6d7378', { at: [-20, 14, -14], scale: [130, 1, 2.4] }),
        ...[-90, -60, -30, 0, 30, 50].map((x) => part(box, '#55595e', { at: [x, 5, 0], scale: [0.8, 9, 3.4] })),
        part(box, '#7d7468', { at: [74, 7, -24], scale: [36, 12, 18] }),
        ...stacks.map((s) => part(post, '#6f7378', { at: [s.x, s.h / 2 + 1, s.z], scale: [1.6, s.h, 1.6] })),
      ]),
      painted(),
    ),
  );
  // Work lights up every tower and along the racks: sodium, with a few cold white.
  const work = lights([
    ...towers.flatMap((t, n) => Array.from({ length: Math.floor(t.h / 6) }, (_, i) => part(bulb, (i + n) % 4 === 0 ? '#e8f4ff' : SODIUM, { at: [t.x + t.r + 0.6, 6 + i * 6, t.z + (i % 2 ? 1.5 : -1.5)], scale: [1.5, 1.5, 1.5] }))),
    ...Array.from({ length: 20 }, (_, i) => part(bulb, SODIUM, { at: [-92 + i * 9, 11, 2.4], scale: [1.3, 1.3, 1.3] })),
    ...[-88, -60, -32, 40, 68, 96].map((x) => part(bulb, '#e8f4ff', { at: [x, 16, 42], scale: [1, 1, 1] })),
    ...stacks.map((s) => part(bulb, '#ff3b30', { at: [s.x + 1.4, s.h * 0.6, s.z], scale: [0.9, 0.9, 0.9] })),
  ]);
  root.add(work.mesh);
  // The flares: a flame at the top of each stack that never holds still.
  const flames = stacks.map((s) => {
    const material = new MeshBasicMaterial({ color: '#ff9a3c', fog: false });
    const mesh = new Mesh(flame, material);
    mesh.position.set(s.x, s.h + 1, s.z);
    root.add(mesh);
    return { mesh, material };
  });
  return {
    root,
    update(time, glow) {
      work.material.color.setScalar(lit(glow));
      flames.forEach(({ mesh, material }, i) => {
        const gust = 0.5 + 0.5 * Math.sin(time * (2.3 + i * 0.7) + i * 2) * Math.sin(time * (5.1 + i) + i);
        const height = 16 + 12 * gust;
        mesh.scale.set(8 + 2 * gust, height, 8 + 2 * gust);
        mesh.position.y = stacks[i]!.h + 1 + height / 2;
        mesh.rotation.z = 0.25 * Math.sin(time * 1.7 + i);
        // A flare burns as bright by day as by night; it only looks brighter in the dark.
        material.color.set('#ff6a1c').multiplyScalar(1.1 + 0.4 * gust);
      });
    },
  };
}

/** A shrimp boat, bow toward +z: hull, wheelhouse, mast, and an outrigger boom raised either side. */
function shrimpBoat(x: number, z: number, hull: string): BufferGeometry[] {
  return [
    part(box, hull, { at: [x, 1.1, z], scale: [4.6, 2, 14] }),
    part(box, '#e9e2d0', { at: [x, 1.9, z], scale: [4.8, 0.4, 14.2] }),
    part(box, '#e9e2d0', { at: [x, 3.6, z + 3], scale: [3.2, 3, 3.6] }),
    part(box, '#3a3d45', { at: [x, 5.3, z + 3], scale: [3.6, 0.3, 4] }),
    part(post, '#4b3f35', { at: [x, 7, z - 0.5], scale: [0.3, 10, 0.3] }),
    ...[-1, 1].map((side) => part(box, '#4b3f35', { at: [x + side * 3.4, 8, z - 0.5], rotate: [0, 0, -side * 0.62], scale: [0.22, 11, 0.22] })),
    // Nets hung to dry from the booms.
    ...[-1, 1].map((side) => part(box, '#5f7a5a', { at: [x + side * 4.6, 6.2, z - 0.5], scale: [0.1, 5, 2.4] })),
  ];
}

function shrimpDocks(): Landmark {
  const root = new Group();
  const deckY = 1.3;
  // Local +x is the shore; the dock runs out along -x.
  const berths = [
    // Moored alongside, clear of the deck: each hull is 14 m long and lies 4 m off it.
    { x: -24, z: -13.5, hull: '#3f5d57' },
    { x: -36, z: 13.5, hull: '#7a3b34' },
    { x: -50, z: -13.5, hull: '#35506b' },
  ];
  root.add(
    new Mesh(
      merge([
        part(box, '#7a6a58', { at: [-DOCK_LENGTH / 2, deckY, 0], scale: [DOCK_LENGTH, 0.5, 5] }),
        ...Array.from({ length: 8 }, (_, i) => [-1, 1].map((side) => part(post, '#4b3f35', { at: [-4 - i * 7, deckY / 2 - 1, side * 2.2], scale: [0.7, deckY + 2.4, 0.7] }))).flat(),
        // The ice house at the head of the dock, on its own stilts.
        part(box, '#c2b39a', { at: [-9, deckY + 3.4, -8.5], scale: [12, 6, 9] }),
        part(roof, '#4a5560', { at: [-9, deckY + 8, -8.5], scale: [13, 3.4, 10] }),
        ...[-14, -4].flatMap((x) => [-12, -5].map((z) => part(post, '#4b3f35', { at: [x, deckY / 2 - 1, z], scale: [0.7, deckY + 2.4, 0.7] }))),
        part(box, '#9aa1a8', { at: [-9, deckY + 4.8, -3.2], rotate: [0.5, 0, 0], scale: [2.4, 0.4, 5] }),
        ...berths.flatMap((b) => shrimpBoat(b.x, b.z, b.hull)),
        // Crates and ice chests on the deck.
        ...[-24, -29, -43].map((x, i) => part(box, i % 2 ? '#e9e2d0' : '#8fb7b3', { at: [x, deckY + 0.8, 1.2], scale: [1.6, 1.1, 1.2] })),
      ]),
      painted(),
    ),
  );
  const sign = signPanel(signTexture([{ text: 'TIDEWATER ICE', colour: '#bfe9ff', size: 88 }], 768, 150), '#bfe9ff', 8.4, 1.7);
  // On the ice house's shoreward wall, where the street can read it.
  sign.mesh.position.set(-2.9, deckY + 4.6, -8.5);
  sign.mesh.rotation.y = Math.PI / 2;
  sign.material.fog = false;
  const work = lights([
    ...Array.from({ length: 6 }, (_, i) => part(bulb, SODIUM, { at: [-6 - i * 9, deckY + 4.2, 2.4], scale: [0.6, 0.6, 0.6] })),
    // A deck light and a masthead light on every boat.
    ...berths.flatMap((b) => [part(bulb, '#e8f4ff', { at: [b.x, 6.2, b.z + 3], scale: [0.7, 0.7, 0.7] }), part(bulb, '#ff3b30', { at: [b.x, 12.2, b.z - 0.5], scale: [0.4, 0.4, 0.4] })]),
  ]);
  root.add(sign.mesh, work.mesh);
  return {
    root,
    update(_time, glow) {
      work.material.color.setScalar(lit(glow));
      sign.material.color.setScalar(0.45 + 0.9 * glow);
    },
  };
}

function stiltHouses(): Landmark {
  const root = new Group();
  const walls = ['#8f4a34', '#c2b39a', '#7d8f86', '#9c6b4f', '#b7a6c9'];
  const houses = [
    { x: -20, z: -16, w: 8, d: 7, turn: 0.2 },
    { x: 2, z: -22, w: 7, d: 8, turn: -0.15 },
    { x: 21, z: -8, w: 9, d: 7, turn: 0.4 },
    { x: -12, z: 12, w: 7, d: 7, turn: -0.3 },
    // The bait shop: longer and lower, with the sign.
    { x: 14, z: 17, w: 12, d: 7, turn: 0 },
  ];
  const floor = 4.2;
  const built: BufferGeometry[] = [];
  const windows: BufferGeometry[] = [];
  houses.forEach((h, i) => {
    const turn = (geometry: BufferGeometry): BufferGeometry => geometry.rotateY(h.turn).translate(h.x, 0, h.z);
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => built.push(turn(part(post, '#4b3f35', { at: [sx * (h.w / 2 - 0.5), floor / 2 - 1, sz * (h.d / 2 - 0.5)], scale: [0.5, floor + 2, 0.5] })))));
    built.push(turn(part(box, '#7a6a58', { at: [0, floor, 0], scale: [h.w + 2.4, 0.35, h.d + 2.4] })));
    built.push(turn(part(box, walls[i % walls.length]!, { at: [0, floor + 1.9, 0], scale: [h.w, 3.5, h.d] })));
    built.push(turn(part(roof, '#5a3a2e', { at: [0, floor + 4.9, 0], scale: [h.w + 1.6, 2.6, h.d + 1.6] })));
    // Steps down to the water, and a skiff tied up below.
    built.push(turn(part(box, '#7a6a58', { at: [h.w / 2 + 1.6, floor / 2, 0], rotate: [0, 0, 0.9], scale: [0.25, floor + 1.6, 1.4] })));
    built.push(turn(part(box, '#9aa1a8', { at: [h.w / 2 + 3.4, 0.3, 1], scale: [1.4, 0.5, 4] })));
    // A lit window on every side, so the houses show from any road, and a porch light.
    windows.push(turn(part(box, WARM, { at: [h.w * 0.2, floor + 2.1, -h.d / 2 - 0.06], scale: [1.3, 1.2, 0.1] })));
    windows.push(turn(part(box, WARM, { at: [-h.w / 2 - 0.06, floor + 2.1, h.d * 0.15], scale: [0.1, 1.2, 1.3] })));
    windows.push(turn(part(box, WARM, { at: [-h.w * 0.2, floor + 2.1, h.d / 2 + 0.06], scale: [1.3, 1.2, 0.1] })));
    windows.push(turn(part(box, WARM, { at: [h.w / 2 + 0.06, floor + 2.1, -h.d * 0.15], scale: [0.1, 1.2, 1.3] })));
    windows.push(turn(part(bulb, SODIUM, { at: [h.w / 2 + 1.2, floor + 3.2, h.d / 2], scale: [0.45, 0.45, 0.45] })));
  });
  // Plank walkways between the houses.
  built.push(part(box, '#7a6a58', { at: [-9, floor, -19], rotate: [0, 0.27, 0], scale: [16, 0.25, 1.4] }));
  built.push(part(box, '#7a6a58', { at: [1, floor, 14.5], rotate: [0, -0.19, 0], scale: [16, 0.25, 1.4] }));
  root.add(new Mesh(merge(built), painted()));
  const glow = lights(windows);
  const shop = houses[4]!;
  const sign = signPanel(signTexture([{ text: "MUDDY'S BAIT", colour: '#ffe36e', size: 84 }, { text: 'ICE · TACKLE', colour: '#9be8a0', size: 52 }], 640, 220), '#ffe36e', 8.5, 2.9);
  const shopSign = readableBothWays(sign);
  shopSign.position.set(shop.x, floor + 7.4, shop.z);
  root.add(glow.mesh, shopSign);
  return {
    root,
    update(_time, night) {
      glow.material.color.setScalar(lit(night));
      sign.material.color.setScalar(0.45 + 0.9 * night);
    },
  };
}

const BUILDERS: Readonly<Record<LandmarkKind, () => Landmark>> = { pier, 'shrimp-docks': shrimpDocks, refinery, 'stilt-houses': stiltHouses };

/** The Landmark for `site`, placed. */
export function createLandmark(site: LandmarkSite): Landmark {
  const landmark = BUILDERS[site.kind]();
  landmark.root.position.set(site.x, 0, site.z);
  landmark.root.rotation.y = site.yaw;
  return landmark;
}
