import { BufferGeometry, Mesh, Texture } from 'three';
import { expect, test } from 'vitest';
import { createCarModel } from '../../src/render/car-model';
import { generatedModels } from '../../src/render/generated-models';
import { codeBuiltModels, shedDetail } from '../../src/render/models';

// Shedding lasts for the visit, so this has a file (and a module instance) to itself.
test('once the machine is found slow, vehicles are code-built, and a car already on screen swaps its textured body', () => {
  const texturedShape = {
    parts: [{ geometry: new BufferGeometry(), finish: 'paint' as const, map: new Texture() }],
    roof: 1.4,
    seat: { z: 0, y: 0.8 },
  };
  const models = generatedModels({ hatchback: { civilian: texturedShape, police: texturedShape } });
  const car = createCarModel({ type: 'hatchback', colour: 'red', owner: 'civilian' }, models);
  const state = {
    type: 'hatchback',
    colour: 'red',
    owner: 'civilian',
    damage: 0,
    driver: null,
    stalled: false,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    wheels: [],
  } as never;
  const geometries = (): BufferGeometry[] => car.root.children.filter((child): child is Mesh => child instanceof Mesh).map((mesh) => mesh.geometry);

  car.update(state, state, 1, 0);
  expect(models.vehicle('hatchback', false)).toBe(texturedShape);
  expect(geometries()).toContain(texturedShape.parts[0]!.geometry);

  shedDetail();

  car.update(state, state, 1, 0);
  expect(models.vehicle('hatchback', false).parts[0]?.geometry).toBe(codeBuiltModels.vehicle('hatchback', false).parts[0]?.geometry);
  expect(geometries()).not.toContain(texturedShape.parts[0]!.geometry);
  expect(geometries()).toContain(codeBuiltModels.vehicle('hatchback', false).parts[0]!.geometry);
});
