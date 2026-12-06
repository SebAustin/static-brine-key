import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  OctahedronGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
} from 'three';
import { districtAt, type District, type Obstacle, type Rect, type Road, type Service, type WorldLayout } from '../sim';

/** Grey-box palette: one colour family per District so each reads differently (ticket 17 replaces this). */
const LAND: Record<District, string> = {
  marina: '#3a4f57',
  'motel-strip': '#3b3946',
  causeway: '#3f4a3c',
  backroads: '#3c4632',
};
const BUILDINGS: Record<District, readonly string[]> = {
  marina: ['#e9d8a6', '#94d2bd', '#f4f1de'],
  'motel-strip': ['#ff6b9a', '#f4a261', '#ffcad4', '#c77dff'],
  causeway: ['#e9c46a', '#d4a373'],
  backroads: ['#a98467', '#6c584c'],
};
const SURFACE: Record<Road['surface'], string> = { asphalt: '#1f2329', dirt: '#6b5541', bridge: '#55606b' };
const WATER_COLOUR = '#1b6f8a';
const SEA_COLOUR = '#155a70';
const TREE_COLOUR = '#2d6a4f';
const WALL_COLOUR = '#c9c3b8';
const SHED_COLOUR = '#8d6e52';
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
const LAYER = { land: 0, water: 1, dirt: 2, asphalt: 3, bridge: 4 } as const;
type Layer = keyof typeof LAYER;

function layeredMaterial(colour: string, layer: Layer): MeshLambertMaterial {
  const order = LAYER[layer];
  return new MeshLambertMaterial({
    color: colour,
    polygonOffset: order > 0,
    polygonOffsetFactor: -order,
    polygonOffsetUnits: -order * 4,
  });
}

const layerHeight = (layer: Layer): number => LAYER[layer] * 0.004;

function flat(rect: Rect, layer: Layer, colour: string): Mesh {
  const mesh = new Mesh(new PlaneGeometry(rect.maxX - rect.minX, rect.maxZ - rect.minZ), layeredMaterial(colour, layer));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((rect.minX + rect.maxX) / 2, layerHeight(layer), (rect.minZ + rect.maxZ) / 2);
  mesh.renderOrder = LAYER[layer];
  return mesh;
}

const roadMaterials = new Map<Road['surface'], MeshLambertMaterial>();
function roadMaterial(surface: Road['surface']): MeshLambertMaterial {
  let material = roadMaterials.get(surface);
  if (!material) {
    material = layeredMaterial(SURFACE[surface], surface);
    roadMaterials.set(surface, material);
  }
  return material;
}

function roadMesh(road: Road): Mesh {
  const dx = road.to.x - road.from.x;
  const dz = road.to.z - road.from.z;
  const length = Math.hypot(dx, dz);
  // Extend by half the width so junctions overlap cleanly.
  const mesh = new Mesh(new PlaneGeometry(road.width, length + road.width), roadMaterial(road.surface));
  mesh.rotation.order = 'YXZ';
  mesh.rotation.y = Math.atan2(dx, dz);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((road.from.x + road.to.x) / 2, layerHeight(road.surface), (road.from.z + road.to.z) / 2);
  mesh.renderOrder = LAYER[road.surface];
  return mesh;
}

/** One draw call for many boxes (or cones): each obstacle becomes a scaled, coloured instance. */
function instanced(
  obstacles: readonly Obstacle[],
  geometry: BufferGeometry,
  colourOf: (o: Obstacle, i: number) => string,
  shape: (o: Obstacle) => { y: number; sx: number; sy: number; sz: number } = (o) => ({
    y: o.centre.y,
    sx: o.halfExtents.x * 2,
    sy: o.halfExtents.y * 2,
    sz: o.halfExtents.z * 2,
  }),
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, new MeshLambertMaterial(), obstacles.length);
  const colour = new Color();
  obstacles.forEach((o, i) => {
    const s = shape(o);
    tmpQuat.setFromAxisAngle(UP, o.yaw);
    tmpMatrix.compose(tmpPosition.set(o.centre.x, s.y, o.centre.z), tmpQuat, tmpScale.set(s.sx, s.sy, s.sz));
    mesh.setMatrixAt(i, tmpMatrix);
    mesh.setColorAt(i, colour.set(colourOf(o, i)));
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/** Builds the static grey-box island. Presentation only: it reads the layout and never changes it. */
export function createIslandView(layout: WorldLayout): Group {
  const root = new Group();
  const { halfX, halfZ } = layout.bounds;

  const sea = flat({ minX: -halfX * 4, maxX: halfX * 4, minZ: -halfZ * 4, maxZ: halfZ * 4 }, 'land', SEA_COLOUR);
  sea.position.y = -0.4;
  root.add(sea);
  if (layout.districts.length === 0) {
    root.add(flat({ minX: -halfX, maxX: halfX, minZ: -halfZ, maxZ: halfZ }, 'land', '#2b3a42'));
  }
  layout.districts.forEach(({ district, area }) => root.add(flat(area, 'land', LAND[district])));
  layout.water.forEach((water) => root.add(flat(water, 'water', WATER_COLOUR)));
  layout.roads.forEach((road) => root.add(roadMesh(road)));

  const byKind = (kind: Obstacle['kind']) => layout.obstacles.filter((o) => o.kind === kind);
  const unitBox = new BoxGeometry(1, 1, 1);

  const buildings = byKind('building');
  if (buildings.length > 0) {
    root.add(
      instanced(buildings, unitBox, (o, i) => {
        const palette = BUILDINGS[districtAt(layout, o.centre.x, o.centre.z) ?? 'motel-strip'];
        return palette[i % palette.length] ?? '#888888';
      }),
    );
  }

  const trees = byKind('tree');
  if (trees.length > 0) {
    const cone = new ConeGeometry(0.5, 1, 7);
    root.add(
      instanced(trees, cone, () => TREE_COLOUR, (o) => ({
        y: o.centre.y,
        sx: o.halfExtents.x * 3,
        sy: o.halfExtents.y * 2,
        sz: o.halfExtents.z * 3,
      })),
    );
  }

  const walls = byKind('wall');
  if (walls.length > 0) root.add(instanced(walls, unitBox, () => WALL_COLOUR));
  const sheds = byKind('shed');
  if (sheds.length > 0) root.add(instanced(sheds, unitBox, () => SHED_COLOUR));
  const barriers = byKind('barrier');
  if (barriers.length > 0) root.add(instanced(barriers, unitBox, (_, i) => BARRIER_COLOURS[i % 2]!));

  layout.services.forEach((service) => root.add(serviceMarker(service)));
  return root;
}

/**
 * A respray bay is a glowing pad on the kerb with a diamond overhead; a wardrobe stash is a glowing
 * ring on the pavement with a smaller diamond. Neither has a collider: they are markers, not props.
 */
function serviceMarker(service: Service): Group {
  const colour = SERVICE_COLOUR[service.kind];
  const glow = new MeshLambertMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.6, transparent: true, opacity: 0.55 });
  const marker = new Group();
  marker.position.set(service.position.x, 0, service.position.z);
  marker.rotation.y = service.heading;
  const respray = service.kind === 'respray';
  const pad = respray
    ? new Mesh(new BoxGeometry(3.2, 0.04, 6), glow)
    : new Mesh(new CylinderGeometry(1.1, 1.1, 0.04, 20), glow);
  pad.position.y = 0.06;
  const diamond = new Mesh(new OctahedronGeometry(respray ? 0.7 : 0.4), new MeshLambertMaterial({ color: colour, emissive: colour }));
  diamond.position.y = respray ? 4.2 : 2.6;
  marker.add(pad, diamond);
  return marker;
}
