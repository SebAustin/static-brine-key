import { BoxGeometry, BufferAttribute, BufferGeometry, type Mesh, type Object3D } from 'three';
import { VEHICLE_SPECS, wheelMountPoints, type VehicleSpec, type VehicleType } from '../sim';
import { merge, part } from './kit';
import { codeBuiltModels, isDetailShed, type ModelSource, type VehicleShape } from './models';
import { fetchTexturedShell, fitTexturedBody, TEXTURED_BODIES, type TexturedBody, type TexturedShell } from './textured-body';

type TexturedBodies = Readonly<Partial<Record<VehicleType, TexturedBody>>>;

/**
 * Vehicle bodies from generated model files (see ASSETS.md), standing in for the code-built ones
 * type by type. A generated body is one untextured shell, wheels and all. It is sized and placed
 * so its wheel arches sit over the car's physics wheels, its own wheels are cut away and its arches
 * opened round the game's (which turn, steer and ride the suspension), and it is drawn in flat facets in the car's paint, with
 * its window panels as glass, a dark interior behind them and the game's own lamps: so it takes
 * resprays, damage and the Night like any other car.
 */

/**
 * What the fit needs to know about one model file. Every length is in the file's own units, with
 * the car turned nose to +z.
 */
export interface GeneratedBody {
  /** Where the file is served. It is symmetrical about its centre line. */
  readonly url: string;
  /** The axis the file's nose points along. */
  readonly forward: 'x' | 'z';
  /** The wheels modelled into the shell, which are cut away. */
  readonly wheels: {
    readonly radius: number;
    /** Height of the axles. */
    readonly y: number;
    /** Where the front and rear axles are, along the car. */
    readonly front: number;
    readonly rear: number;
    /** The wheels lie further from the centre line than this. */
    readonly inside: number;
  };
  /**
   * The windows are panels of the shell: its faces above `sill` and below `top` that lean less
   * than `lean` towards the sky (so not the roof or the bonnet), do not face the ground, and lie
   * within `reach` of the centre line (so not the mirrors) are glass. A face that crosses the sill
   * is cut along it. Pillars are glass too: the glasshouse reads as one band.
   */
  readonly windows: {
    readonly sill: number;
    readonly top: number;
    readonly lean: number;
    readonly reach: number;
    /** Where the glass starts and ends along the car, for a body with panels behind or ahead of its windows. */
    readonly rear?: number;
    readonly front?: number;
  };
  /**
   * A police car's white panels: the doors (the flanks between `rear` and `front`, below the sill)
   * and the roof above them. Only a police car is drawn with them.
   */
  readonly livery?: { readonly rear: number; readonly front: number };
  /** Where the cabin starts and ends along the car, at sill height: the interior fills it. */
  readonly cabin: { readonly front: number; readonly rear: number };
  /** Centres of the lamps on one side: [out from the centre line, up, along]. */
  readonly headlamp: readonly [number, number, number];
  readonly taillamp: readonly [number, number, number];
  /** Where the driver's head comes: along the car and up. */
  readonly seat: { readonly z: number; readonly y: number };
}

type Bodies = Readonly<Partial<Record<VehicleType, GeneratedBody>>>;

/** The types that have a generated body. Each file was measured once (scripts/compare-models.ts shows it beside the code-built one). */
export const GENERATED_BODIES: Bodies = {
  // Each from drawn views of a low-poly car (docs/trials): a faceted shell with solid window panels.
  hatchback: {
    url: '/models/hatchback.glb',
    forward: 'x',
    wheels: { radius: 0.067, y: -0.15, front: 0.297, rear: -0.324, inside: 0.14 },
    windows: { sill: 0.062, top: 0.2, lean: 0.8, reach: 0.215 },
    cabin: { front: 0.17, rear: -0.41 },
    headlamp: [0.155, -0.02, 0.47],
    taillamp: [0.172, 0.02, -0.48],
    seat: { z: -0.03, y: 0.15 },
  },
  // A fastback: its rear window lies nearly flat, so glass is told from the deck and bonnet by where it is.
  muscle: {
    url: '/models/muscle.glb',
    forward: 'x',
    wheels: { radius: 0.076, y: -0.086, front: 0.285, rear: -0.32, inside: 0.135 },
    windows: { sill: 0.078, top: 0.152, lean: 0.985, reach: 0.2, rear: -0.36, front: 0.14 },
    cabin: { front: 0.1, rear: -0.3 },
    headlamp: [0.16, -0.005, 0.488],
    taillamp: [0.15, 0.02, -0.492],
    seat: { z: -0.08, y: 0.125 },
  },
  // Only the cab has windows: the load space behind it is solid.
  van: {
    url: '/models/van.glb',
    forward: 'x',
    wheels: { radius: 0.063, y: -0.174, front: 0.315, rear: -0.313, inside: 0.1 },
    windows: { sill: 0.06, top: 0.225, lean: 0.85, reach: 0.2, rear: 0.1 },
    cabin: { front: 0.26, rear: 0.02 },
    headlamp: [0.14, -0.06, 0.488],
    taillamp: [0.17, -0.05, -0.495],
    seat: { z: 0.2, y: 0.19 },
  },
  // The police cruiser: a plain saloon, which the game paints black and white and tops with its light bar.
  cruiser: {
    url: '/models/cruiser.glb',
    forward: 'x',
    wheels: { radius: 0.072, y: -0.093, front: 0.301, rear: -0.27, inside: 0.11 },
    windows: { sill: 0.066, top: 0.155, lean: 0.8, reach: 0.2 },
    livery: { rear: -0.17, front: 0.13 },
    cabin: { front: 0.14, rear: -0.25 },
    headlamp: [0.15, 0.005, 0.492],
    taillamp: [0.17, 0.01, -0.495],
    seat: { z: -0.02, y: 0.13 },
  },
};

/** How much of its travel a parked car's suspension hangs at: where the wheels sit under the body. */
export const REST_SAG = 0.6;
/** Everything this much further out than a modelled wheel's tread is body (the arch), and stays. */
export const ARCH_CLEARANCE = 1.1;
/** The arch opened round each of the game's wheels: this many flat sides, clear of the tyre by this much of its radius. */
const ARCH_SIDES = 10;
export const TYRE_CLEARANCE = 1.12;
/** A face leaning further towards the ground than this is an underside, not a window. */
const UNDERSIDE = -0.3;
/** Lamp size in metres: across, up, and proud of the body. */
const LAMP = [0.34, 0.11, 0.05] as const;
const UPHOLSTERY = '#14161a';
const SEAT = '#23262d';
const LIVERY = '#f1f1ee';

type Point = readonly [number, number, number];
type Triangle = readonly [Point, Point, Point];

export interface Fit {
  readonly scale: number;
  readonly up: number;
  readonly along: number;
}

/** The shell's triangles, turned nose to +z, in the file's units. */
function trianglesOf(shell: BufferGeometry, body: GeneratedBody): Triangle[] {
  const source = shell.index ? shell.toNonIndexed() : shell;
  const from = source.getAttribute('position');
  if (!from || from.count < 3) throw new Error('A generated body has no shape');
  // A nose along +x turns to +z by a quarter turn about the vertical: (x, y, z) -> (-z, y, x).
  const point = (i: number): Point => (body.forward === 'x' ? [-from.getZ(i), from.getY(i), from.getX(i)] : [from.getX(i), from.getY(i), from.getZ(i)]);
  const triangles: Triangle[] = [];
  for (let i = 0; i + 2 < from.count; i += 3) triangles.push([point(i), point(i + 1), point(i + 2)]);
  return triangles;
}

/** The scale and offsets that take the file's units to the car's physics frame. */
export function fitOf(body: Pick<GeneratedBody, 'wheels'>, spec: VehicleSpec, length: number): Fit {
  const [front, , rear] = wheelMountPoints(spec);
  if (!front || !rear) throw new Error('A vehicle needs front and rear wheels');
  const wheelbase = body.wheels.front - body.wheels.rear;
  if (wheelbase <= 0 || length <= 0) throw new Error('A generated body has no length');
  // Between filling the collision box and matching the wheelbase: neither is far out.
  const scale = ((spec.halfExtents.z * 2) / length + (front.z - rear.z) / wheelbase) / 2;
  return {
    scale,
    up: front.y - spec.suspensionRestLength * REST_SAG - body.wheels.y * scale,
    along: -((body.wheels.front + body.wheels.rear) / 2) * scale,
  };
}

const mean = (triangle: Triangle, axis: 0 | 1 | 2): number => (triangle[0][axis] + triangle[1][axis] + triangle[2][axis]) / 3;

/** How far a triangle's face leans towards the sky: 1 flat on its back, 0 upright, -1 face down. */
function leanOf([a, b, c]: Triangle): number {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
  const length = Math.hypot(...normal);
  return length === 0 ? 1 : normal[1] / length;
}

/** A flat cut through the car: the side where `along * z + up * y >= offset` is kept. */
interface Cut {
  readonly along: number;
  readonly up: number;
  readonly offset: number;
}

const flipped = (cut: Cut): Cut => ({ along: -cut.along, up: -cut.up, offset: -cut.offset });

/** The part of a triangle on the kept side of `cut`, as triangles wound the same way. */
function clip(triangle: Triangle, cut: Cut): Triangle[] {
  const depth = (p: Point): number => cut.along * p[2] + cut.up * p[1] - cut.offset;
  const kept: Point[] = [];
  triangle.forEach((from, i) => {
    const to = triangle[(i + 1) % 3]!;
    const a = depth(from);
    const b = depth(to);
    if (a >= 0) kept.push(from);
    if (a >= 0 !== b >= 0) {
      const t = a / (a - b);
      kept.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t]);
    }
  });
  const first = kept[0];
  if (!first) return [];
  const pieces: Triangle[] = [];
  for (let i = 1; i + 1 < kept.length; i++) pieces.push([first, kept[i]!, kept[i + 1]!]);
  return pieces;
}

/** The flat sides of an arch opening of `radius` (to its flats) round an axle at (`z`, `y`): each keeps what lies outside it. */
function archSides(z: number, y: number, radius: number): Cut[] {
  return Array.from({ length: ARCH_SIDES }, (_, i) => {
    const angle = ((i + 0.5) / ARCH_SIDES) * Math.PI * 2;
    const along = Math.cos(angle);
    const up = Math.sin(angle);
    return { along, up, offset: along * z + up * y + radius };
  });
}

/** What is left of `triangle` outside the opening bounded by `sides`. */
function outside(triangle: Triangle, sides: readonly Cut[]): Triangle[] {
  const left: Triangle[] = [];
  let within: Triangle[] = [triangle];
  for (const side of sides) {
    const inner = flipped(side);
    left.push(...within.flatMap((piece) => clip(piece, side)));
    within = within.flatMap((piece) => clip(piece, inner));
    if (within.length === 0) break;
  }
  return left;
}

/** The shell sorted into body and glass, without its modelled wheels and opened round the game's. */
function sortShell(
  triangles: readonly Triangle[],
  body: GeneratedBody,
  arches: readonly (readonly Cut[])[],
  police: boolean,
): { paint: Triangle[]; glass: Triangle[]; livery: Triangle[] } {
  const reach = body.wheels.radius * ARCH_CLEARANCE;
  const { windows, wheels } = body;
  const edges: Cut[] = [{ along: 0, up: 1, offset: windows.sill }];
  if (windows.rear !== undefined) edges.push({ along: 1, up: 0, offset: windows.rear });
  if (windows.front !== undefined) edges.push({ along: -1, up: 0, offset: -windows.front });
  const paint: Triangle[] = [];
  const glass: Triangle[] = [];
  const livery: Triangle[] = [];
  const doors = police ? body.livery : undefined;
  /** Bodywork with the arches opened in it. Only what reaches the flanks can be in a wheel's way. */
  const opened = (triangle: Triangle): Triangle[] =>
    triangle.some((point) => Math.abs(point[0]) >= wheels.inside)
      ? arches.reduce<Triangle[]>((pieces, sides) => pieces.flatMap((piece) => outside(piece, sides)), [triangle])
      : [triangle];
  /** One piece of bodywork, sorted into glass and `panel` (the car's paint, or a police car's white). */
  const sort = (piece: Triangle, lean: number, panel: Triangle[]): void => {
    if (Math.abs(mean(piece, 0)) < windows.reach && mean(piece, 1) < windows.top && lean < windows.lean && lean > UNDERSIDE) {
      // Glass is what lies above the sill and between the lines; the rest of the face stays bodywork.
      let panes: Triangle[] = [piece];
      for (const edge of edges) {
        panel.push(...panes.flatMap((pane) => clip(pane, flipped(edge))).flatMap(opened));
        panes = panes.flatMap((pane) => clip(pane, edge));
      }
      glass.push(...panes);
      return;
    }
    panel.push(...opened(piece));
  };
  for (const triangle of triangles) {
    const x = Math.abs(mean(triangle, 0));
    const y = mean(triangle, 1);
    const z = mean(triangle, 2);
    if (x >= wheels.inside && Math.min(Math.hypot(y - wheels.y, z - wheels.front), Math.hypot(y - wheels.y, z - wheels.rear)) < reach) continue;
    const lean = leanOf(triangle);
    // A police car's doors and roof are white: the flanks between the door lines, and what faces the sky above them.
    if (!doors || !(lean >= windows.lean ? y > windows.sill : x >= wheels.inside)) {
      sort(triangle, lean, paint);
      continue;
    }
    const behind: Cut = { along: -1, up: 0, offset: -doors.rear };
    const ahead: Cut = { along: 1, up: 0, offset: doors.front };
    clip(triangle, behind).forEach((piece) => sort(piece, lean, paint));
    clip(triangle, ahead).forEach((piece) => sort(piece, lean, paint));
    clip(triangle, flipped(behind))
      .flatMap((piece) => clip(piece, flipped(ahead)))
      .forEach((piece) => sort(piece, lean, livery));
  }
  return { paint, glass, livery };
}

/** Triangles as a flat-shaded geometry in the car's frame. */
function faceted(triangles: readonly Triangle[], fit: Fit, colour?: string): BufferGeometry {
  const at = new Float32Array(triangles.length * 9);
  triangles.forEach((triangle, i) => triangle.forEach(([x, y, z], corner) => at.set([x * fit.scale, y * fit.scale + fit.up, z * fit.scale + fit.along], i * 9 + corner * 3)));
  const shaped = new BufferGeometry();
  shaped.setAttribute('position', new BufferAttribute(at, 3));
  // No corner is shared between triangles, so each face gets its own normal: flat facets.
  shaped.computeVertexNormals();
  // Trim is coloured per vertex.
  return colour ? part(shaped, colour) : shaped;
}

const box = new BoxGeometry(1, 1, 1);

/**
 * What shows through the windows: a dark tub filling the cabin up to the sills (it also lines the
 * wheel arches), a dashboard and a rear bench.
 */
function interior(body: GeneratedBody, fit: Fit): BufferGeometry {
  const { windows, cabin, wheels, seat } = body;
  const block = (colour: string, x: number, [low, high]: readonly [number, number], [rear, front]: readonly [number, number]) =>
    part(box, colour, {
      at: [0, ((low + high) / 2) * fit.scale + fit.up, ((rear + front) / 2) * fit.scale + fit.along],
      scale: [x * 2 * fit.scale, (high - low) * fit.scale, (front - rear) * fit.scale],
    });
  const sill = windows.sill - 0.012;
  const width = windows.reach - 0.03;
  const depth = (cabin.front - cabin.rear) * 0.06;
  const shoulder = sill + (seat.y - sill) * 0.55;
  return merge([
    block(UPHOLSTERY, width, [wheels.y, sill], [cabin.rear, cabin.front]),
    block(SEAT, width * 0.9, [sill, sill + (seat.y - sill) * 0.25], [cabin.front - depth * 2, cabin.front]),
    block(SEAT, width * 0.9, [sill, shoulder], [(cabin.rear + seat.z) / 2 - depth, (cabin.rear + seat.z) / 2]),
  ]);
}

/** Head (warm) and tail (red) lamps where this body carries them, as the code-built cars have them. */
export function lamps(body: Pick<GeneratedBody, 'headlamp' | 'taillamp'>, fit: Fit, size: readonly [number, number, number] = LAMP): BufferGeometry {
  const lamp = ([x, y, z]: readonly [number, number, number], side: number, colour: string) =>
    part(box, colour, { at: [side * x * fit.scale, y * fit.scale + fit.up, z * fit.scale + fit.along], scale: [...size] });
  return merge([
    lamp(body.headlamp, -1, '#fff2c4'),
    lamp(body.headlamp, 1, '#fff2c4'),
    lamp(body.taillamp, -1, '#ff2a4a'),
    lamp(body.taillamp, 1, '#ff2a4a'),
  ]);
}

/** A generated shell as a vehicle body in `spec`'s physics frame. */
export function fitBody(shell: BufferGeometry, body: GeneratedBody, spec: VehicleSpec, police = false): VehicleShape {
  const triangles = trianglesOf(shell, body);
  let tail = Infinity;
  let nose = -Infinity;
  let top = -Infinity;
  for (const triangle of triangles) {
    for (const point of triangle) {
      tail = Math.min(tail, point[2]);
      nose = Math.max(nose, point[2]);
      top = Math.max(top, point[1]);
    }
  }
  const fit = fitOf(body, spec, nose - tail);
  // The game's wheels, in the file's units: the shell's wheelbase rarely matches the physics one.
  const [front, , rear] = wheelMountPoints(spec);
  const tyre = (spec.wheelRadius * TYRE_CLEARANCE) / fit.scale;
  const arches = [front, rear].map((mount) => archSides(((mount?.z ?? 0) - fit.along) / fit.scale, body.wheels.y, tyre));
  const { paint, glass, livery } = sortShell(triangles, body, arches, police);
  const trim = interior(body, fit);
  return {
    parts: [
      { geometry: faceted(paint, fit), finish: 'paint' },
      { geometry: livery.length > 0 ? merge([trim, faceted(livery, fit, LIVERY)]) : trim, finish: 'trim' },
      { geometry: faceted(glass, fit), finish: 'glass' },
      { geometry: lamps(body, fit), finish: 'lights' },
    ],
    roof: top * fit.scale + fit.up,
    seat: { z: body.seat.z * fit.scale + fit.along, y: body.seat.y * fit.scale + fit.up },
  };
}

/** The fitted bodies of one type: as a civilian's, and as a police car (the same unless it has a livery). */
export interface FittedBody {
  readonly civilian: VehicleShape;
  readonly police: VehicleShape;
}

/** A ModelSource that draws `fitted` bodies in place of the code-built ones of their types. */
export function generatedModels(fitted: Readonly<Partial<Record<VehicleType, FittedBody>>>): ModelSource {
  return {
    ...codeBuiltModels,
    vehicle(type, police) {
      const body = fitted[type];
      // A machine found too slow for these gets the code-built bodies for the rest of the visit.
      if (!body || isDetailShed()) return codeBuiltModels.vehicle(type, police);
      return police ? body.police : body.civilian;
    },
  };
}

/** The one shell in a loaded file. A generated file is a single mesh with no placement of its own. */
function shellOf(root: Object3D): BufferGeometry {
  const meshes: Mesh[] = [];
  root.traverse((node) => {
    if ((node as Mesh).isMesh) meshes.push(node as Mesh);
  });
  const [mesh] = meshes;
  if (!mesh || meshes.length > 1) throw new Error(`expected one mesh in the file, found ${meshes.length}`);
  return mesh.geometry;
}

/**
 * Load and fit every generated body, and answer with a source that uses them. A file that fails
 * to load, or does not fit, is reported and its type keeps the code-built body: the game never
 * breaks for want of a model. Once `giveUp` settles, the bodies still on their way are left out
 * (code-built for this visit) and the source is answered with those that arrived. The other
 * parameters are there for tests.
 */
export async function loadGeneratedModels(
  report: (message: string) => void = console.warn,
  bodies: Bodies = GENERATED_BODIES,
  fetchShell: (url: string) => Promise<BufferGeometry> = fetchGltfShell,
  textured: TexturedBodies = TEXTURED_BODIES,
  fetchTextured: (url: string) => Promise<TexturedShell> = fetchTexturedShell,
  giveUp: Promise<unknown> = new Promise(() => {}),
): Promise<ModelSource> {
  const fitted: Partial<Record<VehicleType, FittedBody>> = {};
  const all = Promise.all(
    (Object.entries(bodies) as [VehicleType, GeneratedBody][]).map(async ([type, body]) => {
      // A realistic body comes first; the faceted one stands in if it will not load or fit.
      const realistic = textured[type];
      if (realistic) {
        try {
          const shell = await fetchTextured(realistic.url);
          const civilian = fitTexturedBody(shell, realistic, VEHICLE_SPECS[type]);
          fitted[type] = { civilian, police: realistic.livery ? fitTexturedBody(shell, realistic, VEHICLE_SPECS[type], true) : civilian };
          return;
        } catch (error) {
          report(`Realistic ${type} body not used (${realistic.url}): ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      try {
        const shell = await fetchShell(body.url);
        const civilian = fitBody(shell, body, VEHICLE_SPECS[type]);
        fitted[type] = { civilian, police: body.livery ? fitBody(shell, body, VEHICLE_SPECS[type], true) : civilian };
      } catch (error) {
        report(`Generated ${type} body not used (${body.url}): ${error instanceof Error ? error.message : String(error)}`);
      }
    }),
  );
  await Promise.race([all, giveUp]);
  // A copy: a body that arrives after this is not used.
  return generatedModels({ ...fitted });
}

async function fetchGltfShell(url: string): Promise<BufferGeometry> {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  return shellOf((await new GLTFLoader().loadAsync(url)).scene);
}
