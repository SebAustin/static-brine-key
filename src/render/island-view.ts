import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  Shape,
  Vector3,
  type BufferGeometry,
  type Material,
  type MeshToonMaterial,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { districtAt, DISTRICTS, type Obstacle, type Rect, type Road, type Service, type WorldLayout } from '../sim';
import { createFacadeMaterial } from './facade-shader';
import { createHeroProp, type HeroProp } from './hero-props';
import { DISTRICT_STYLES, districtProps, hash01, heroSites, roadMarkings, wallColour, type Prop, type PropKind } from './district-kit';
import type { Grade } from './palette';
import { toon } from './toon';

const SURFACE: Record<Road['surface'], string> = { asphalt: '#262a33', dirt: '#7a6148', bridge: '#5d6670' };
const WATER_COLOUR = '#1f8a9e';
const SEA_COLOUR = '#17667c';
const WALL_COLOUR = '#d8d0c2';
const SHED_COLOUR = '#8d6e52';
const PINES = ['#2d6a4f', '#40916c', '#1b4332', '#52796f'];
/** Roadblocks into Districts closed tonight: hazard yellow, unmistakable. */
const BARRIER_COLOURS = ['#ffcc00', '#1d1a20'] as const;
/** Same colours as the map markers: amber for respray shops, violet for wardrobe stashes. */
const SERVICE_COLOUR: Record<Service['kind'], string> = { respray: '#ffb347', wardrobe: '#b98cff' };

const tmpMatrix = new Matrix4();
const tmpPosition = new Vector3();
const tmpScale = new Vector3();
const tmpQuat = new Quaternion();
const UP = new Vector3(0, 1, 0);

/**
 * Ground layers are nearly coplanar, which makes distant surfaces flicker (z-fighting). Each layer
 * is drawn a few millimetres apart AND pulled toward the camera in depth by a growing polygon
 * offset, so the higher layer always wins without visibly floating above the physics ground.
 */
const LAYER = { land: 0, water: 1, dirt: 2, asphalt: 3, bridge: 4, marking: 5 } as const;
type Layer = keyof typeof LAYER;

function layeredMaterial(colour: string, layer: Layer): MeshToonMaterial {
  const order = LAYER[layer];
  const material = toon(colour, {}, true);
  material.polygonOffset = order > 0;
  material.polygonOffsetFactor = -order;
  material.polygonOffsetUnits = -order * 4;
  return material;
}

const layerHeight = (layer: Layer): number => LAYER[layer] * 0.004;

function flat(rect: Rect, layer: Layer, colour: string): Mesh {
  const mesh = new Mesh(new PlaneGeometry(rect.maxX - rect.minX, rect.maxZ - rect.minZ), layeredMaterial(colour, layer));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((rect.minX + rect.maxX) / 2, layerHeight(layer), (rect.minZ + rect.maxZ) / 2);
  mesh.renderOrder = LAYER[layer];
  return mesh;
}

const roadMaterials = new Map<Road['surface'], MeshToonMaterial>();
function roadMaterial(surface: Road['surface']): MeshToonMaterial {
  let material = roadMaterials.get(surface);
  if (!material) {
    material = layeredMaterial(SURFACE[surface], surface);
    roadMaterials.set(surface, material);
  }
  return material;
}

/** One road's surface as geometry in world space: a strip from end to end, flat on the ground. */
function roadGeometry(road: Road): BufferGeometry {
  const dx = road.to.x - road.from.x;
  const dz = road.to.z - road.from.z;
  const length = Math.hypot(dx, dz);
  // Extend by half the width so junctions overlap cleanly.
  return new PlaneGeometry(road.width, length + road.width)
    .rotateX(-Math.PI / 2)
    .rotateY(Math.atan2(dx, dz))
    .translate((road.from.x + road.to.x) / 2, layerHeight(road.surface), (road.from.z + road.to.z) / 2);
}

/** Every road of one surface as a single mesh: one draw call for all the asphalt on the island. */
function roadMeshes(roads: readonly Road[]): Mesh[] {
  return (['dirt', 'asphalt', 'bridge'] as const).flatMap((surface) => {
    const parts = roads.filter((r) => r.surface === surface).map(roadGeometry);
    if (parts.length === 0) return [];
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    if (!merged) return [];
    const mesh = new Mesh(merged, roadMaterial(surface));
    mesh.renderOrder = LAYER[surface];
    return [mesh];
  });
}

/** Several flat rectangles of one layer and colour as a single mesh. */
function flats(rects: readonly Rect[], layer: Layer, colour: string): Mesh[] {
  if (rects.length === 0) return [];
  const parts = rects.map((rect) =>
    new PlaneGeometry(rect.maxX - rect.minX, rect.maxZ - rect.minZ)
      .rotateX(-Math.PI / 2)
      .translate((rect.minX + rect.maxX) / 2, layerHeight(layer), (rect.minZ + rect.maxZ) / 2),
  );
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) return [];
  const mesh = new Mesh(merged, layeredMaterial(colour, layer));
  mesh.renderOrder = LAYER[layer];
  return [mesh];
}

interface Instance {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly yaw: number;
  readonly colour: string;
}

/** One draw call for many copies of a shape: each instance is moved, scaled, turned and coloured. */
function instanced(geometry: BufferGeometry, material: Material, items: readonly Instance[]): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, items.length);
  const colour = new Color();
  items.forEach((o, i) => {
    tmpQuat.setFromAxisAngle(UP, o.yaw);
    tmpMatrix.compose(tmpPosition.set(o.x, o.y, o.z), tmpQuat, tmpScale.set(o.sx, o.sy, o.sz));
    mesh.setMatrixAt(i, tmpMatrix);
    mesh.setColorAt(i, colour.set(o.colour));
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

const boxOf = (o: Obstacle, colour: string): Instance => ({
  x: o.centre.x,
  y: o.centre.y,
  z: o.centre.z,
  sx: o.halfExtents.x * 2,
  sy: o.halfExtents.y * 2,
  sz: o.halfExtents.z * 2,
  yaw: o.yaw,
  colour,
});

/** A unit triangular prism: base 1 x 1 at y = 0, ridge 1 high, ridge running along z. */
function prism(): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0, 1);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
  geometry.translate(0, 0, -0.5);
  return geometry;
}

/**
 * Each prop kind's unit shape. Most are centred on the origin; the ridge prism stands on its base,
 * so a ridge prop's y is the roof it sits on.
 */
const unitBox = new BoxGeometry(1, 1, 1);
const PROP_SHAPES: Readonly<Record<PropKind, () => BufferGeometry>> = {
  cornice: () => unitBox,
  ridge: prism,
  awning: () => unitBox,
  chimney: () => unitBox,
  'air-unit': () => unitBox,
  tank: () => new CylinderGeometry(0.5, 0.5, 1, 12),
  'tank-roof': () => new ConeGeometry(0.5, 1, 12),
  silo: () => new CylinderGeometry(0.5, 0.5, 1, 14),
  'silo-cap': () => new CylinderGeometry(0.1, 0.5, 1, 14),
  neon: () => unitBox,
  hull: () => new CylinderGeometry(0.5, 0.35, 1, 6).rotateX(Math.PI / 2),
  'boat-cabin': () => unitBox,
};

export interface IslandView {
  readonly root: Group;
  /** Show or hide the District kits' props (the low graphics quality hides them). */
  showProps(visible: boolean): void;
  /** Follow the Night: windows, neon and landmarks glow by `grade.glow`. */
  update(time: number, grade: Grade): void;
}

/** Builds Brine Key's look from its layout. Presentation only: it reads the layout and never changes it. */
export function createIslandView(layout: WorldLayout): IslandView {
  const root = new Group();
  const { halfX, halfZ } = layout.bounds;

  const sea = flat({ minX: -halfX * 4, maxX: halfX * 4, minZ: -halfZ * 4, maxZ: halfZ * 4 }, 'land', SEA_COLOUR);
  sea.position.y = -0.4;
  root.add(sea);
  if (layout.districts.length === 0) {
    root.add(flat({ minX: -halfX, maxX: halfX, minZ: -halfZ, maxZ: halfZ }, 'land', '#2b3a42'));
  }
  layout.districts.forEach(({ district, area }) => root.add(flat(area, 'land', DISTRICT_STYLES[district].land)));
  flats(layout.water, 'water', WATER_COLOUR).forEach((mesh) => root.add(mesh));
  roadMeshes(layout.roads).forEach((mesh) => root.add(mesh));

  const markings = roadMarkings(layout.roads);
  if (markings.length > 0) {
    const material = layeredMaterial('#e9e2d0', 'marking');
    const dashes = instanced(
      new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      material,
      markings.map((m) => ({ x: m.x, y: layerHeight('marking'), z: m.z, sx: 0.25, sy: 1, sz: m.length, yaw: m.yaw, colour: '#ffffff' })),
    );
    dashes.renderOrder = LAYER.marking;
    root.add(dashes);
  }

  const byKind = (kind: Obstacle['kind']) => layout.obstacles.filter((o) => o.kind === kind);

  // Buildings: one instanced mesh per District, each with its own window grid drawn by the shader.
  const facades = DISTRICTS.map((district) => {
    const buildings = byKind('building').filter((b) => (districtAt(layout, b.centre.x, b.centre.z) ?? 'motel-strip') === district);
    const facade = createFacadeMaterial(DISTRICT_STYLES[district].windows, DISTRICT_STYLES[district].windowGlow);
    if (buildings.length > 0) root.add(instanced(unitBox, facade.material, buildings.map((b) => boxOf(b, wallColour(district, b)))));
    return facade;
  });

  // Every façade prop of one kind is one instanced mesh; neon glows unlit, so it reads at night.
  const props = districtProps(layout);
  const propLayer = new Group();
  root.add(propLayer);
  const neonMaterial = new MeshBasicMaterial({ color: '#ffffff' });
  const kinds = [...new Set(props.map((p) => p.kind))];
  kinds.forEach((kind) => {
    const items: Prop[] = props.filter((p) => p.kind === kind);
    propLayer.add(instanced(PROP_SHAPES[kind](), kind === 'neon' ? neonMaterial : toon('#ffffff'), items));
  });

  // Pines: a trunk and two stacked cones, each tree a little different.
  const trees = byKind('tree');
  if (trees.length > 0) {
    const tree = (o: Obstacle, part: 'trunk' | 'low' | 'high'): Instance => {
      const height = o.halfExtents.y * 2;
      const width = o.halfExtents.x * 3.2;
      const shade = PINES[Math.floor(hash01(o.centre.x, o.centre.z) * PINES.length)]!;
      if (part === 'trunk') return { x: o.centre.x, y: height * 0.15, z: o.centre.z, sx: 0.4, sy: height * 0.3, sz: 0.4, yaw: 0, colour: '#5b4636' };
      const low = part === 'low';
      return {
        x: o.centre.x,
        y: height * (low ? 0.45 : 0.75),
        z: o.centre.z,
        sx: width * (low ? 1 : 0.7),
        sy: height * (low ? 0.55 : 0.45),
        sz: width * (low ? 1 : 0.7),
        yaw: hash01(o.centre.z, o.centre.x) * Math.PI,
        colour: shade,
      };
    };
    const coneShape = new ConeGeometry(0.5, 1, 7);
    root.add(instanced(new CylinderGeometry(0.5, 0.5, 1, 6), toon('#ffffff'), trees.map((o) => tree(o, 'trunk'))));
    root.add(instanced(coneShape, toon('#ffffff'), trees.map((o) => tree(o, 'low'))));
    root.add(instanced(coneShape, toon('#ffffff'), trees.map((o) => tree(o, 'high'))));
  }

  const plain = toon('#ffffff');
  const walls = byKind('wall');
  if (walls.length > 0) root.add(instanced(unitBox, plain, walls.map((o) => boxOf(o, WALL_COLOUR))));
  const sheds = byKind('shed');
  if (sheds.length > 0) root.add(instanced(unitBox, plain, sheds.map((o) => boxOf(o, SHED_COLOUR))));
  const barriers = byKind('barrier');
  if (barriers.length > 0) root.add(instanced(unitBox, plain, barriers.map((o, i) => boxOf(o, BARRIER_COLOURS[i % 2]!))));

  layout.services.forEach((service) => root.add(serviceMarker(service)));

  const heroes: HeroProp[] = layout.districts.length > 0 ? heroSites(layout).map(createHeroProp) : [];
  heroes.forEach((hero) => root.add(hero.root));

  return {
    root,
    showProps(visible) {
      propLayer.visible = visible;
    },
    update(time, grade) {
      facades.forEach((facade) => facade.setGlow(grade.glow));
      neonMaterial.color.setScalar(0.35 + 0.65 * grade.glow);
      heroes.forEach((hero) => hero.update(time, grade.glow));
    },
  };
}

/**
 * A respray bay is a glowing pad on the kerb with a diamond overhead; a wardrobe stash is a glowing
 * ring on the pavement with a smaller diamond. Neither has a collider: they are markers, not props.
 */
function serviceMarker(service: Service): Group {
  const colour = SERVICE_COLOUR[service.kind];
  const glow = toon(colour, { glow: true, emissiveIntensity: 0.6, opacity: 0.55 });
  const marker = new Group();
  marker.position.set(service.position.x, 0, service.position.z);
  marker.rotation.y = service.heading;
  const respray = service.kind === 'respray';
  const pad = respray ? new Mesh(new BoxGeometry(3.2, 0.04, 6), glow) : new Mesh(new CylinderGeometry(1.1, 1.1, 0.04, 20), glow);
  pad.position.y = 0.06;
  const diamond = new Mesh(new OctahedronGeometry(respray ? 0.7 : 0.4), toon(colour, { glow: true }));
  diamond.position.y = respray ? 4.2 : 2.6;
  marker.add(pad, diamond);
  return marker;
}
