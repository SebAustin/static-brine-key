import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { VEHICLE_SPECS, wheelMountPoints } from '../../src/sim';
import { fitBody, GENERATED_BODIES, generatedModels, loadGeneratedModels, type GeneratedBody } from '../../src/render/generated-models';
import { codeBuiltModels, type Finish, type VehicleShape } from '../../src/render/models';
import { fitTexturedBody, type TexturedShell } from '../../src/render/textured-body';

const SPEC = VEHICLE_SPECS.hatchback;

/** A stand-in shell in file units: a body one unit long (0.3 high, top at 0.19) with a wheel block at each corner, off-centre along the car. */
const BODY: GeneratedBody = {
  url: '/models/test.glb',
  forward: 'z',
  wheels: { radius: 0.07, y: -0.14, front: 0.3, rear: -0.34, inside: 0.12 },
  windows: { sill: 0.05, top: 0.18, lean: 0.8, reach: 0.23 },
  cabin: { front: 0.15, rear: -0.4 },
  headlamp: [0.15, 0, 0.46],
  taillamp: [0.16, 0.03, -0.48],
  seat: { z: -0.03, y: 0.12 },
};

function shell(): BufferGeometry {
  const body = new BoxGeometry(0.44, 0.3, 1).translate(0, 0.04, 0);
  const wheel = (x: number, z: number) => new BoxGeometry(0.06, 0.1, 0.1).translate(x, BODY.wheels.y, z);
  const merged = mergeGeometries([body, wheel(0.17, 0.3), wheel(-0.17, 0.3), wheel(0.17, -0.34), wheel(-0.17, -0.34)]);
  if (!merged) throw new Error('Could not build the test shell');
  return merged;
}

const partOf = (shape: VehicleShape, finish: Finish): BufferGeometry => {
  const found = shape.parts.find((part) => part.finish === finish);
  if (!found) throw new Error(`No ${finish} part`);
  return found.geometry;
};

const boxOf = (geometry: BufferGeometry): Box3 => new Box3().setFromBufferAttribute(geometry.getAttribute('position') as never);

/** Height of a file-unit `y` once fitted: found from the roof, which is the shell's top (0.19). */
const fittedHeight = (shape: VehicleShape, y: number): number => {
  const full = fitBody(shell(), { ...BODY, wheels: { ...BODY.wheels, inside: 10 } }, SPEC);
  const paint = boxOf(partOf(full, 'paint'));
  const perUnit = (paint.max.y - paint.min.y) / 0.38; // wheel-block underside (-0.19) to roof (0.19)
  return shape.roof - (0.19 - y) * perUnit;
};

describe('a generated body fitted to a car', () => {
  it('is drawn in paint, trim, glass and lights, like a code-built body', () => {
    const shape = fitBody(shell(), BODY, SPEC);

    expect(shape.parts.map((part) => part.finish)).toEqual(['paint', 'trim', 'glass', 'lights']);
    shape.parts.forEach((part) => expect(part.geometry.getAttribute('position').count).toBeGreaterThan(0));
    // Trim and lamps are coloured per vertex, as their shared materials expect.
    expect(partOf(shape, 'trim').getAttribute('color')).toBeDefined();
    expect(partOf(shape, 'lights').getAttribute('color')).toBeDefined();
  });

  it("cuts the shell's own wheels away, so the game's wheels are the only ones", () => {
    const withWheels = fitBody(shell(), { ...BODY, wheels: { ...BODY.wheels, inside: 10 } }, SPEC);
    const shape = fitBody(shell(), BODY, SPEC);

    // The wheel blocks were the lowest things on the shell: without them it ends at the body's underside.
    expect(boxOf(partOf(shape, 'paint')).min.y).toBeGreaterThan(boxOf(partOf(withWheels, 'paint')).min.y + 0.1);
  });

  it('sits its wheel arches over the physics wheels: centred between the axles, at the height the wheels hang', () => {
    const body = { ...BODY, wheels: { ...BODY.wheels, inside: 10 } }; // keep the wheel blocks, to find them
    const paint = partOf(fitBody(shell(), body, SPEC), 'paint');
    const [front, , rear] = wheelMountPoints(SPEC);
    const positions = paint.getAttribute('position');
    const low = boxOf(paint).min.y + 0.05;
    const along: number[] = [];
    for (let i = 0; i < positions.count; i++) if (positions.getY(i) < low) along.push(positions.getZ(i));

    expect((Math.max(...along) + Math.min(...along)) / 2).toBeCloseTo((front!.z + rear!.z) / 2, 5);
    expect(boxOf(paint).min.y).toBeLessThan(front!.y);
    expect(boxOf(paint).min.y).toBeGreaterThan(front!.y - SPEC.suspensionRestLength - SPEC.wheelRadius);
  });

  it('draws its upright faces above the sill as glass, cut straight along the sill, and the rest in paint', () => {
    const shape = fitBody(shell(), BODY, SPEC);
    const glass = partOf(shape, 'glass');
    const sill = fittedHeight(shape, BODY.windows.sill);

    // The box's sides cross the sill: the glass starts exactly on it, not at a triangle's corner below.
    expect(boxOf(glass).min.y).toBeCloseTo(sill, 4);
    expect(boxOf(glass).max.y).toBeCloseTo(shape.roof, 4);
    const normals = glass.getAttribute('normal');
    for (let i = 0; i < normals.count; i++) expect(Math.abs(normals.getY(i))).toBeLessThan(0.8);
    // The roof faces the sky and stays painted, and the paint below the sill is still there.
    const paint = partOf(shape, 'paint');
    expect(boxOf(paint).max.y).toBeCloseTo(shape.roof, 4);
    expect(boxOf(paint).min.y).toBeLessThan(sill);
  });

  it('loses no surface when it cuts a face along the sill', () => {
    const area = (geometry: BufferGeometry): number => {
      const p = geometry.getAttribute('position');
      let total = 0;
      for (let i = 0; i < p.count; i += 3) {
        const u = [p.getX(i + 1) - p.getX(i), p.getY(i + 1) - p.getY(i), p.getZ(i + 1) - p.getZ(i)] as const;
        const v = [p.getX(i + 2) - p.getX(i), p.getY(i + 2) - p.getY(i), p.getZ(i + 2) - p.getZ(i)] as const;
        total += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
      }
      return total;
    };
    const uncut = fitBody(shell(), { ...BODY, windows: { ...BODY.windows, reach: 0 } }, SPEC); // no glass at all
    const cut = fitBody(shell(), BODY, SPEC);

    expect(area(partOf(cut, 'paint')) + area(partOf(cut, 'glass'))).toBeCloseTo(area(partOf(uncut, 'paint')), 4);
  });

  it('keeps every cut face turned the way it was', () => {
    const shape = fitBody(shell(), BODY, SPEC);
    const centre = boxOf(partOf(shape, 'paint')).getCenter(new Vector3());

    // The stand-in body is a box: every face of it, cut or not, must still face away from its middle.
    for (const finish of ['paint', 'glass'] as const) {
      const positions = partOf(shape, finish).getAttribute('position');
      const normals = partOf(shape, finish).getAttribute('normal');
      for (let i = 0; i < positions.count; i += 3) {
        const outward = new Vector3(positions.getX(i), positions.getY(i), positions.getZ(i)).sub(centre);
        const normal = new Vector3(normals.getX(i), normals.getY(i), normals.getZ(i));
        // Wheel-arch cuts leave slivers near the body's own planes; a face pointing inward would be far below zero.
        expect(normal.dot(outward.normalize())).toBeGreaterThan(-1e-6);
      }
    }
  });

  it('keeps the interior and the driver inside the body, below the roof', () => {
    const shape = fitBody(shell(), BODY, SPEC);
    const body = boxOf(partOf(shape, 'paint'));
    const inside = boxOf(partOf(shape, 'trim'));

    expect(inside.min.x).toBeGreaterThan(body.min.x);
    expect(inside.max.x).toBeLessThan(body.max.x);
    expect(inside.min.z).toBeGreaterThan(body.min.z);
    expect(inside.max.z).toBeLessThan(body.max.z);
    expect(inside.max.y).toBeLessThan(shape.roof);
    expect(shape.seat.y).toBeLessThan(shape.roof);
    expect(Math.abs(shape.seat.z)).toBeLessThan(SPEC.halfExtents.z);
  });

  it('paints a police car\'s doors and roof white, and only a police car\'s', () => {
    const body: GeneratedBody = { ...BODY, livery: { rear: -0.2, front: 0.1 } };
    const civilian = fitBody(shell(), body, SPEC);
    const police = fitBody(shell(), body, SPEC, true);
    const corners = (shape: VehicleShape, finish: Finish): number => partOf(shape, finish).getAttribute('position').count;

    // The white panels move from the paint to the trim, and the glass stays where it was.
    expect(corners(police, 'trim')).toBeGreaterThan(corners(civilian, 'trim'));
    // They end exactly on the door lines.
    const civilianTrim = boxOf(partOf(civilian, 'trim'));
    const policeTrim = boxOf(partOf(police, 'trim'));
    expect(policeTrim.max.x).toBeGreaterThan(civilianTrim.max.x);
    // (A cut along a door line can split a pane in two, so compare where the glass is, not how many pieces.)
    expect(boxOf(partOf(police, 'glass')).min.distanceTo(boxOf(partOf(civilian, 'glass')).min)).toBeCloseTo(0, 4);
    expect(boxOf(partOf(police, 'glass')).max.distanceTo(boxOf(partOf(civilian, 'glass')).max)).toBeCloseTo(0, 4);
    // The panels lie between the door lines: the nose and tail stay in the car's paint.
    const paint = boxOf(partOf(police, 'paint'));
    const whole = boxOf(partOf(civilian, 'paint'));
    expect(paint.max.z).toBeCloseTo(whole.max.z, 4);
    expect(paint.min.z).toBeCloseTo(whole.min.z, 4);
    expect(partOf(police, 'trim').getAttribute('color')).toBeDefined();
  });

  it('glazes only between the lines a body gives, when it gives them', () => {
    const everywhere = boxOf(partOf(fitBody(shell(), BODY, SPEC), 'glass'));
    const cab = boxOf(partOf(fitBody(shell(), { ...BODY, windows: { ...BODY.windows, rear: 0.1 } }, SPEC), 'glass'));

    expect(cab.max.z).toBeCloseTo(everywhere.max.z, 4);
    expect(cab.min.z).toBeGreaterThan(everywhere.min.z + 1);
  });

  it('turns a shell modelled nose along x to face +z', () => {
    const straight = boxOf(partOf(fitBody(shell(), BODY, SPEC), 'paint'));
    const turned = boxOf(partOf(fitBody(shell().rotateY(Math.PI / 2), { ...BODY, forward: 'x' }, SPEC), 'paint'));

    expect(turned.max.z - turned.min.z).toBeCloseTo(straight.max.z - straight.min.z, 4);
    expect(turned.max.x - turned.min.x).toBeCloseTo(straight.max.x - straight.min.x, 4);
    expect(turned.min.y).toBeCloseTo(straight.min.y, 4);
  });

  it('refuses a shell with no shape or no length', () => {
    expect(() => fitBody(new BufferGeometry(), BODY, SPEC)).toThrow(/no shape/);
    expect(() => fitBody(shell(), { ...BODY, wheels: { ...BODY.wheels, front: -0.5 } }, SPEC)).toThrow(/no length/);
  });
});

describe('the generated model source', () => {
  it('draws a generated body for its type and the code-built one for everything else', () => {
    const civilian = fitBody(shell(), BODY, SPEC);
    const police = fitBody(shell(), { ...BODY, livery: { rear: -0.2, front: 0.1 } }, SPEC, true);
    const source = generatedModels({ hatchback: { civilian, police } });

    expect(source.vehicle('hatchback', false)).toBe(civilian);
    expect(source.vehicle('hatchback', true)).toBe(police);
    expect(source.vehicle('scooter', false).parts[0]?.geometry).toBe(codeBuiltModels.vehicle('scooter', false).parts[0]?.geometry);
    expect(source.person).toBe(codeBuiltModels.person);
  });
});

describe('loading the generated models', () => {
  it('fits each file once, as it loads', async () => {
    const reports: string[] = [];
    let fetched = 0;

    const source = await loadGeneratedModels(
      (message) => reports.push(message),
      { hatchback: BODY },
      async () => {
        fetched += 1;
        return shell();
      },
      {},
    );

    expect(reports).toEqual([]);
    expect(fetched).toBe(1);
    expect(source.vehicle('hatchback', false).parts.map((part) => part.finish)).toEqual(['paint', 'trim', 'glass', 'lights']);
    expect(source.vehicle('hatchback', false)).toBe(source.vehicle('hatchback', true));
  });

  it.each([
    ['cannot be fetched', async (): Promise<BufferGeometry> => Promise.reject(new Error('404'))],
    ['has no shape', async (): Promise<BufferGeometry> => new BufferGeometry()],
  ])('says so and keeps the code-built body when a file %s', async (_, fetchShell) => {
    const reports: string[] = [];

    const source = await loadGeneratedModels((message) => reports.push(message), { hatchback: BODY }, fetchShell, {});

    expect(reports).toHaveLength(1);
    expect(reports[0]).toContain('/models/test.glb');
    expect(source.vehicle('hatchback', false).parts[0]?.geometry).toBe(codeBuiltModels.vehicle('hatchback', false).parts[0]?.geometry);
  });
});

describe('a realistic body', () => {
  const REAL = { url: '/models/real.glb', forward: 'z' as const, wheels: BODY.wheels, windows: BODY.windows, headlamp: BODY.headlamp, taillamp: BODY.taillamp, seat: BODY.seat };
  const textured = async (): Promise<TexturedShell> => {
    const geometry = shell();
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 2), 2));
    return { geometry, map: new Texture() };
  };

  it('is drawn in place of the faceted body, as one textured part with the game lamps', async () => {
    const reports: string[] = [];
    let faceted = 0;
    const source = await loadGeneratedModels(
      (message) => reports.push(message),
      { hatchback: BODY },
      async () => {
        faceted += 1;
        return shell();
      },
      { hatchback: REAL },
      textured,
    );

    expect(reports).toEqual([]);
    expect(faceted).toBe(0);
    const shape = source.vehicle('hatchback', false);
    expect(shape.parts.map((part) => part.finish)).toEqual(['paint', 'lights']);
    expect(shape.parts[0]?.map).toBeInstanceOf(Texture);
  });

  it('drops its own wheels and anything over the game tyres, and sits on the physics wheels', async () => {
    const shape = fitTexturedBody(await textured(), REAL, SPEC);
    const body = shape.parts[0]!.geometry;
    const all = shell().toNonIndexed().getAttribute('position').count;
    expect(body.getAttribute('position').count).toBeLessThan(all);
    expect(body.getAttribute('uv').count).toBe(body.getAttribute('position').count);
    // The test shell's sides above the sill are its glasshouse; its roof and lower flanks are not.
    const glazing = Array.from(body.getAttribute('glazing').array as Float32Array);
    expect(glazing).toContain(1);
    expect(glazing).toContain(0);
    const [front] = wheelMountPoints(SPEC);
    expect(boxOf(body).min.y).toBeLessThan(front!.y);
  });

  it('paints a police car white on its doors and roof, and nothing else', async () => {
    const shell = await textured();
    const share = (police: boolean): number[] => Array.from(fitTexturedBody(shell, { ...REAL, livery: { rear: -0.2, front: 0.1 } }, SPEC, police).parts[0]!.geometry.getAttribute('livery').array as Float32Array);
    expect(share(false).every((value) => value === 0)).toBe(true);
    expect(share(true)).toContain(1);
    expect(share(true)).toContain(0);
  });

  it('leaves out a body still on its way when patience runs out, and keeps those that arrived', async () => {
    let giveUp = (): void => {};
    const patience = new Promise<void>((resolve) => (giveUp = resolve));
    const loading = loadGeneratedModels(
      () => {},
      { hatchback: BODY, van: { ...BODY, url: '/models/slow.glb' } },
      (url) => (url === '/models/slow.glb' ? new Promise(() => {}) : Promise.resolve(shell())),
      {},
      undefined,
      patience,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    giveUp();
    const source = await loading;

    expect(source.vehicle('hatchback', false).parts.map((part) => part.finish)).toEqual(['paint', 'trim', 'glass', 'lights']);
    expect(source.vehicle('van', false).parts[0]?.geometry).toBe(codeBuiltModels.vehicle('van', false).parts[0]?.geometry);
  });

  it('gives way to the faceted body when its file will not load', async () => {
    const reports: string[] = [];
    const source = await loadGeneratedModels((message) => reports.push(message), { hatchback: BODY }, async () => shell(), { hatchback: REAL }, () =>
      Promise.reject(new Error('404')),
    );

    expect(reports).toEqual(['Realistic hatchback body not used (/models/real.glb): 404']);
    expect(source.vehicle('hatchback', false).parts.map((part) => part.finish)).toEqual(['paint', 'trim', 'glass', 'lights']);
  });
});

describe('the generated model files', () => {
  it.each(Object.entries(GENERATED_BODIES))('%s fits its car: little longer than its collision box, no wheels left on it, and glazed', async (type, body) => {
    const file = readFileSync(join(import.meta.dirname, '..', '..', 'public', body.url));
    const gltf = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
    let geometry: BufferGeometry | null = null;
    gltf.scene.traverse((node) => {
      const mesh = node as { isMesh?: boolean; geometry?: BufferGeometry };
      if (!geometry && mesh.isMesh && mesh.geometry) geometry = mesh.geometry;
    });
    const spec = VEHICLE_SPECS[type as keyof typeof VEHICLE_SPECS];

    const shape = fitBody(geometry!, body, spec);
    const paint = boxOf(partOf(shape, 'paint'));

    // A shell's wheelbase is shorter for its length than the game's, so the fit runs a little long.
    expect(paint.max.z - paint.min.z).toBeLessThan(spec.halfExtents.z * 2 * 1.15);
    // Wing mirrors stand out past the body.
    expect(paint.max.x - paint.min.x).toBeLessThan(spec.halfExtents.x * 2 * 1.3);
    // With its wheels cut away, nothing of the shell hangs as low as a tyre's tread.
    const [front] = wheelMountPoints(spec);
    expect(paint.min.y).toBeGreaterThan(front!.y - spec.suspensionRestLength * 0.6 - spec.wheelRadius * 0.6);
    expect(partOf(shape, 'glass').getAttribute('position').count).toBeGreaterThan(30);
    // The arches are opened round the game's wheels: no bodywork on the flanks is inside a tyre.
    const positions = partOf(shape, 'paint').getAttribute('position');
    const scale = (paint.max.z - paint.min.z) / 1; // the file is one unit long
    const flank = body.wheels.inside * scale * 1.05;
    let nearest = Infinity;
    for (let i = 0; i < positions.count; i++) {
      if (Math.abs(positions.getX(i)) < flank) continue;
      const y = positions.getY(i) - (front!.y - spec.suspensionRestLength * 0.6);
      nearest = Math.min(nearest, Math.hypot(y, positions.getZ(i) - front!.z), Math.hypot(y, positions.getZ(i) + front!.z));
    }
    expect(nearest).toBeGreaterThanOrEqual(spec.wheelRadius);
    // The interior stays inside the shell, where only the windows show it.
    const inside = boxOf(partOf(shape, 'trim'));
    expect(inside.min.x).toBeGreaterThan(paint.min.x);
    expect(inside.max.x).toBeLessThan(paint.max.x);
    expect(inside.max.y).toBeLessThan(shape.roof);
    // Small enough to ship: a body is a few thousand triangles.
    expect(file.byteLength).toBeLessThan(400_000);
  });
});
