import { BufferAttribute, BufferGeometry, type Mesh, type MeshStandardMaterial, type Object3D, type Texture } from 'three';
import { wheelMountPoints, type VehicleSpec, type VehicleType } from '../sim';
import { ARCH_CLEARANCE, fitOf, lamps, REST_SAG, TYRE_CLEARANCE, type GeneratedBody } from './generated-models';
import type { VehicleShape } from './models';

/**
 * A realistic vehicle body from a textured model file (see ASSETS.md). Unlike the faceted shells,
 * its glass, trim and lamps are painted into its texture: the whole body is one part, drawn in the
 * car's paint where the texture is white (paint-tint.ts). Its own wheels are dropped, and so is
 * whatever would cover the game's wheels, which turn, steer and ride the suspension.
 */
export type TexturedBody = Pick<GeneratedBody, 'url' | 'forward' | 'wheels' | 'headlamp' | 'taillamp' | 'seat' | 'livery'> & {
  /** The glasshouse, found as the faceted bodies find their windows: its light grey is glass, not paint. */
  readonly windows: GeneratedBody['windows'];
};

/** One textured mesh as loaded: its shape and the pictures painted on it. */
export interface TexturedShell {
  readonly geometry: BufferGeometry;
  readonly map: Texture;
  readonly normalMap?: Texture;
}

/** A face leaning further towards the ground than this is an underside, not a window. */
const UNDERSIDE = -0.3;
/** The game's lamps on a realistic body: thin, and set into the body's own lamps rather than standing proud of them. */
const FLUSH_LAMP = [0.22, 0.08, 0.02] as const;

/** The game's tyres are this wide; body further out than this short of a wheel's mount is over the tyre. */
const TYRE_REACH = 0.2;

/** Corner `i` of the shell, turned nose to +z: [position, normal, texture coordinate]. */
type Corner = readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number]];

function cornersOf(shell: BufferGeometry, body: TexturedBody): Corner[] {
  const source = shell.index ? shell.toNonIndexed() : shell;
  const position = source.getAttribute('position');
  const normal = source.getAttribute('normal');
  const uv = source.getAttribute('uv');
  if (!position || !normal || !uv || position.count < 3) throw new Error('A textured body needs positions, normals and texture coordinates');
  // A nose along +x turns to +z by a quarter turn about the vertical: (x, y, z) -> (-z, y, x).
  const turn = (x: number, y: number, z: number): [number, number, number] => (body.forward === 'x' ? [-z, y, x] : [x, y, z]);
  const corners: Corner[] = [];
  for (let i = 0; i < position.count; i++) {
    corners.push([turn(position.getX(i), position.getY(i), position.getZ(i)), turn(normal.getX(i), normal.getY(i), normal.getZ(i)), [uv.getX(i), uv.getY(i)]]);
  }
  return corners;
}

/** Which way a triangle faces, as a unit vector ([0, 0, 0] for a sliver). Its y is how far it leans towards the sky. */
function facing(triangle: readonly Corner[]): readonly [number, number, number] {
  const [[a], [b], [c]] = triangle as [Corner, Corner, Corner];
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
  const length = Math.hypot(...n);
  return length === 0 ? [0, 0, 0] : [n[0] / length, n[1] / length, n[2] / length];
}

/** A face turned at least this far towards the side is a flank (a door). */
const FLANK = 0.55;

/** Whether a face (centred at [x, y]) is in the band of windows: upright, above the sill, inside the body's width. */
function inGlasshouse(lean: number, [x, y, z]: readonly [number, number, number], windows: TexturedBody['windows']): boolean {
  if (z < (windows.rear ?? -Infinity) || z > (windows.front ?? Infinity)) return false;
  return y >= windows.sill && y <= windows.top && Math.abs(x) <= windows.reach && lean < windows.lean && lean > UNDERSIDE;
}

/**
 * Whether a face is in a police car's white livery, as the faceted bodies have it: between the door
 * lines, the doors (faces turned to the side, below the sills) and whatever faces the sky above them.
 */
function inLivery([side, lean]: readonly [number, number, number], [, y, z]: readonly [number, number, number], body: TexturedBody): boolean {
  const doors = body.livery;
  if (!doors || z < doors.rear || z > doors.front) return false;
  return lean >= body.windows.lean ? y > body.windows.sill : Math.abs(side) >= FLANK && y <= body.windows.sill && y >= body.wheels.y;
}

/** A textured shell as a vehicle body in `spec`'s physics frame. */
export function fitTexturedBody(shell: TexturedShell, body: TexturedBody, spec: VehicleSpec, police = false): VehicleShape {
  const corners = cornersOf(shell.geometry, body);
  let tail = Infinity;
  let nose = -Infinity;
  let top = -Infinity;
  for (const [[, y, z]] of corners) {
    tail = Math.min(tail, z);
    nose = Math.max(nose, z);
    top = Math.max(top, y);
  }
  const fit = fitOf(body, spec, nose - tail);
  const own = [body.wheels.front, body.wheels.rear];
  const game = wheelMountPoints(spec).map((mount) => ({ x: Math.abs(mount.x), y: mount.y - spec.suspensionRestLength * REST_SAG, z: mount.z }));

  const kept: number[] = [];
  const glazed: number[] = [];
  const white: number[] = [];
  for (let i = 0; i + 2 < corners.length; i += 3) {
    const triangle = [corners[i]!, corners[i + 1]!, corners[i + 2]!];
    const [x, y, z] = [0, 1, 2].map((axis) => triangle.reduce((sum, [point]) => sum + point[axis]!, 0) / 3) as [number, number, number];
    // The model's own wheels.
    if (Math.abs(x) > body.wheels.inside && own.some((axle) => Math.hypot(y - body.wheels.y, z - axle) < body.wheels.radius * ARCH_CLEARANCE)) continue;
    // Anything over the game's tyres, in metres.
    const [mx, my, mz] = [x * fit.scale, y * fit.scale + fit.up, z * fit.scale + fit.along];
    if (game.some((wheel) => Math.abs(mx) > wheel.x - TYRE_REACH && Math.hypot(my - wheel.y, mz - wheel.z) < spec.wheelRadius * TYRE_CLEARANCE)) continue;
    kept.push(i, i + 1, i + 2);
    const face = facing(triangle);
    const glass = inGlasshouse(face[1], [x, y, z], body.windows);
    glazed.push(glass ? 1 : 0);
    white.push(police && !glass && inLivery(face, [x, y, z], body) ? 1 : 0);
  }
  if (kept.length === 0) throw new Error('A textured body has nothing left once its wheels are cut away');

  const positions = new Float32Array(kept.length * 3);
  const normals = new Float32Array(kept.length * 3);
  const uvs = new Float32Array(kept.length * 2);
  const glazing = new Float32Array(kept.length);
  const livery = new Float32Array(kept.length);
  kept.forEach((index, n) => {
    const [[x, y, z], normal, uv] = corners[index]!;
    positions.set([x * fit.scale, y * fit.scale + fit.up, z * fit.scale + fit.along], n * 3);
    normals.set(normal, n * 3);
    uvs.set(uv, n * 2);
    glazing[n] = glazed[Math.floor(n / 3)]!;
    livery[n] = white[Math.floor(n / 3)]!;
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setAttribute('glazing', new BufferAttribute(glazing, 1));
  geometry.setAttribute('livery', new BufferAttribute(livery, 1));

  return {
    parts: [
      { geometry, finish: 'paint', map: shell.map, ...(shell.normalMap ? { normalMap: shell.normalMap } : {}) },
      { geometry: lamps(body, fit, FLUSH_LAMP), finish: 'lights' },
    ],
    roof: top * fit.scale + fit.up,
    seat: { z: body.seat.z * fit.scale + fit.along, y: body.seat.y * fit.scale + fit.up },
  };
}

/** The types that have a realistic body, drawn in place of their faceted one. Each was measured with scripts/measure-model.ts. */
export const TEXTURED_BODIES: Readonly<Partial<Record<VehicleType, TexturedBody>>> = {
  hatchback: {
    url: '/models/hatchback-real.glb',
    forward: 'x',
    wheels: { radius: 0.075, y: -0.123, front: 0.299, rear: -0.322, inside: 0.155 },
    windows: { sill: 0.07, top: 0.2, lean: 0.93, reach: 0.215 },
    // Measured off the reference sheet (docs/trials/hatchback-real-reference-sheet.png).
    headlamp: [0.145, -0.014, 0.455],
    taillamp: [0.14, 0.03, -0.474],
    seat: { z: -0.03, y: 0.14 },
  },
  // A fastback: its rear window lies nearly flat, so the glass is bounded along the car.
  muscle: {
    url: '/models/muscle-real.glb',
    forward: 'x',
    wheels: { radius: 0.068, y: -0.092, front: 0.3, rear: -0.282, inside: 0.14 },
    windows: { sill: 0.07, top: 0.16, lean: 0.985, reach: 0.17, rear: -0.36, front: 0.14 },
    headlamp: [0.14, -0.01, 0.465],
    taillamp: [0.13, 0.0, -0.478],
    seat: { z: -0.08, y: 0.11 },
  },
  // Glass in the cab only: the load space behind it is solid.
  van: {
    url: '/models/van-real.glb',
    forward: 'x',
    wheels: { radius: 0.068, y: -0.145, front: 0.3, rear: -0.29, inside: 0.13 },
    windows: { sill: 0.06, top: 0.21, lean: 0.93, reach: 0.18, rear: 0.1 },
    headlamp: [0.14, -0.06, 0.455],
    taillamp: [0.17, -0.05, -0.485],
    seat: { z: 0.2, y: 0.17 },
  },
  // The police cruiser: a plain saloon, which the game paints black and white and tops with its light bar.
  cruiser: {
    url: '/models/cruiser-real.glb',
    forward: 'x',
    wheels: { radius: 0.066, y: -0.095, front: 0.302, rear: -0.258, inside: 0.135 },
    windows: { sill: 0.07, top: 0.165, lean: 0.93, reach: 0.165 },
    // The door lines, off the reference sheet (docs/trials/cruiser-real-reference-sheet.png).
    livery: { rear: -0.23, front: 0.2 },
    headlamp: [0.14, -0.01, 0.468],
    taillamp: [0.14, 0.0, -0.478],
    seat: { z: -0.02, y: 0.12 },
  },
};

/** The one textured mesh in a loaded file, with the pictures on it. */
export function texturedShellOf(root: Object3D): TexturedShell {
  const meshes: Mesh[] = [];
  root.traverse((node) => {
    if ((node as Mesh).isMesh) meshes.push(node as Mesh);
  });
  const [mesh] = meshes;
  if (!mesh || meshes.length > 1) throw new Error(`expected one mesh in the file, found ${meshes.length}`);
  const material = mesh.material as MeshStandardMaterial;
  if (!material.map) throw new Error('the file has no colour texture');
  return { geometry: mesh.geometry, map: material.map, ...(material.normalMap ? { normalMap: material.normalMap } : {}) };
}

export async function fetchTexturedShell(url: string): Promise<TexturedShell> {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  return texturedShellOf((await new GLTFLoader().loadAsync(url)).scene);
}
