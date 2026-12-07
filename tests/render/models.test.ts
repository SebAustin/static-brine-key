import { Box3, BoxGeometry, Group, Mesh, type MeshToonMaterial, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { VEHICLE_TYPES, type ProtagonistState } from '../../src/sim';
import { createCarModel } from '../../src/render/car-model';
import type { Look } from '../../src/render/character-rig';
import { codeBuiltModels, type Figure, type Motion, type ModelSource, type VehicleShape } from '../../src/render/models';
import { codeBuiltPerson, FAR_FROM, farOff, MOVING, NEAR_AGAIN } from '../../src/render/people';
import { createPedestrianLayer, lookFor } from '../../src/render/pedestrian-view';
import { createProtagonistModel, OUTFIT_LOOKS } from '../../src/render/protagonist-model';
import { PAINT } from '../../src/render/vehicle-colours';

/** A second ModelSource, standing in for generated models: records what it is asked for and freed. */
function fakeSource() {
  const body = new BoxGeometry(2, 1, 4);
  const shape: VehicleShape = { parts: [{ geometry: body, finish: 'paint' }], roof: 2, seat: { z: 0.5, y: 1.5 } };
  const people: { look: Look; stride: number | undefined; moves: Motion[]; disposed: boolean; root: Object3D }[] = [];
  const drivers: { look: Look; figure: Figure; disposed: boolean }[] = [];
  const source: ModelSource = {
    vehicle: () => shape,
    person(look, stride) {
      const record = { look, stride, moves: [] as Motion[], disposed: false, root: new Group() };
      people.push(record);
      return { root: record.root, move: (motion) => void record.moves.push(motion), dispose: () => void (record.disposed = true) };
    },
    seated(look) {
      const record = { look, disposed: false, figure: null as unknown as Figure };
      record.figure = { root: new Group(), dispose: () => void (record.disposed = true) };
      drivers.push(record);
      return record.figure;
    },
  };
  return { source, body, people, drivers };
}

const meshes = (root: Object3D): Mesh[] => {
  const found: Mesh[] = [];
  root.traverse((node) => node instanceof Mesh && found.push(node));
  return found;
};

/** Every joint angle of a rig, to compare two poses. */
const jointAngles = (root: Object3D): number[] => {
  const angles: number[] = [];
  root.traverse((node) => angles.push(node.rotation.x, node.position.y));
  return angles;
};

describe('the code-built models', () => {
  it('give every vehicle type its painted body, trim, glass and lights, shared between cars of a type', () => {
    VEHICLE_TYPES.forEach((type) => {
      const shape = codeBuiltModels.vehicle(type, false);
      expect(shape.parts.map((p) => p.finish)).toEqual(['paint', 'trim', 'glass', 'lights']);
      const again = codeBuiltModels.vehicle(type, false);
      shape.parts.forEach((part, i) => expect(again.parts[i]!.geometry).toBe(part.geometry));
    });
    // A police car wears its own livery.
    expect(codeBuiltModels.vehicle('cruiser', true).parts[1]!.geometry).not.toBe(codeBuiltModels.vehicle('cruiser', false).parts[1]!.geometry);
  });

  it('draw a far-off person as one baked mesh, and the jointed rig again once they come near', () => {
    const person = codeBuiltPerson(lookFor(3));
    const showing = () => person.root.children[0]!;
    const walk = (distance: number, speed = 1.4) => person.move({ speed, seconds: 1 / 60, distance });
    walk(0);
    expect(showing()).toBeInstanceOf(Group);
    walk(FAR_FROM + 1);
    expect(showing()).toBeInstanceOf(Mesh);
    const striding = showing();
    // Between the two thresholds they stay as they were: no flicker on the boundary.
    walk((FAR_FROM + NEAR_AGAIN) / 2);
    expect(showing()).toBe(striding);
    walk(NEAR_AGAIN - 1);
    expect(showing()).toBeInstanceOf(Group);
    expect(person.root.children).toHaveLength(1);
  });

  it('show a far-off person mid-stride only when they are moving faster than a shuffle', () => {
    const person = codeBuiltPerson(lookFor(5));
    person.move({ speed: MOVING + 0.05, seconds: 1 / 60, distance: FAR_FROM + 5 });
    const striding = person.root.children[0];
    person.move({ speed: MOVING - 0.05, seconds: 1 / 60, distance: FAR_FROM + 5 });
    expect(person.root.children[0]).not.toBe(striding);
    person.move({ speed: MOVING + 0.05, seconds: 1 / 60, distance: FAR_FROM + 5 });
    expect(person.root.children[0]).toBe(striding);
  });

  it('freeze the stride while a person is far off, and pick it up where it left off', () => {
    const near = { speed: 2, seconds: 1 / 60, distance: 0 };
    const steady = codeBuiltPerson(lookFor(7));
    const away = codeBuiltPerson(lookFor(7));
    for (let i = 0; i < 10; i++) steady.move(near);
    for (let i = 0; i < 5; i++) away.move(near);
    for (let i = 0; i < 30; i++) away.move({ ...near, distance: FAR_FROM + 10 });
    for (let i = 0; i < 5; i++) away.move(near);
    expect(jointAngles(away.root)).toEqual(jointAngles(steady.root));
  });

  it('tuck the legs in the air', () => {
    const person = codeBuiltPerson(lookFor(2));
    person.move({ speed: 3, seconds: 1 / 60 });
    const running = jointAngles(person.root);
    person.move({ speed: 3, seconds: 1 / 60, airborne: true });
    expect(jointAngles(person.root)).not.toEqual(running);
  });

  it('share the far-off rule: far beyond FAR_FROM, near again only inside NEAR_AGAIN', () => {
    expect(farOff(false, FAR_FROM + 0.1)).toBe(true);
    expect(farOff(false, FAR_FROM - 0.1)).toBe(false);
    expect(farOff(true, NEAR_AGAIN + 0.1)).toBe(true);
    expect(farOff(true, NEAR_AGAIN - 0.1)).toBe(false);
  });

  it('seat a driver with the top of their head at the origin', () => {
    const box = new Box3().setFromObject(codeBuiltModels.seated(OUTFIT_LOOKS['pink-jacket']).root);
    expect(box.max.y).toBeGreaterThan(-0.02);
    expect(box.max.y).toBeLessThan(0.02);
  });
});

describe('another model source, swapped in at the seam', () => {
  it('draws a car from its shape, in its paint, with the driver from the same source at its seat', () => {
    const { source, body, drivers } = fakeSource();
    const car = createCarModel({ type: 'hatchback', colour: 'pink', owner: 'civilian' }, source);
    const bodyMesh = meshes(car.root).find((m) => m.geometry === body);
    expect(bodyMesh).toBeDefined();
    expect((bodyMesh!.material as MeshToonMaterial).color.getHexString()).toBe(PAINT.pink.replace('#', '').toLowerCase());

    car.seat('local', () => lookFor(9));
    expect(drivers.map((d) => d.look)).toEqual([lookFor(9)]);
    const seat = drivers[0]!.figure.root.parent!;
    expect(seat.position.toArray()).toEqual([0, 1.5, 0.5]);
    // The same driver isn't re-seated every frame.
    car.seat('local', () => lookFor(9));
    expect(drivers).toHaveLength(1);
  });

  it('frees a driver who leaves the seat, and the one still in it when the car goes', () => {
    const { source, drivers } = fakeSource();
    const car = createCarModel({ type: 'hatchback', colour: 'teal', owner: 'civilian' }, source);
    car.seat('local', () => lookFor(1));
    car.seat('officer', () => lookFor(2));
    expect(drivers.map((d) => d.disposed)).toEqual([true, false]);
    expect(drivers[0]!.figure.root.parent).toBeNull();
    car.dispose();
    expect(drivers[1]!.disposed).toBe(true);
  });

  it("puts a police light bar on the shape's roof", () => {
    const { source } = fakeSource();
    const car = createCarModel({ type: 'cruiser', colour: 'white', owner: 'police' }, source);
    expect(car.root.children.some((c) => c.position.y === 2 + 0.07)).toBe(true);
  });

  it('dresses each pedestrian from the source, out of step, tells them how far off they are, and frees them when gone', () => {
    const { source, people } = fakeSource();
    const layer = createPedestrianLayer(source);
    const walker = { id: 4, position: { x: 50, y: 0, z: 0 }, heading: 0, fleeing: false };
    layer.update([walker], [walker], 1, 1 / 60, { x: 0, z: 0 });
    expect(people).toHaveLength(1);
    expect(people[0]!.look).toEqual(lookFor(4));
    expect(people[0]!.stride).toBeCloseTo((4 * 1.7) % (Math.PI * 2));
    expect(people[0]!.moves[0]!.distance).toBeCloseTo(50);

    layer.update([walker], [], 1, 1 / 60, { x: 0, z: 0 });
    expect(people[0]!.disposed).toBe(true);
    expect(layer.root.children).toHaveLength(0);
  });

  it('dresses Rosa from the source and tells her when she is in the air', () => {
    const { source, people } = fakeSource();
    const rosa = createProtagonistModel(source);
    const onFoot = { mode: 'on-foot', outfit: 'pink-jacket', position: { x: 0, y: 1, z: 0 }, heading: 0, groundSpeed: 2, verticalSpeed: 3 } as unknown as ProtagonistState;
    rosa.update(onFoot, onFoot, 1, 1 / 60);
    expect(people[0]!.look).toEqual(OUTFIT_LOOKS['pink-jacket']);
    expect(people[0]!.moves[0]).toEqual({ speed: 2, seconds: 1 / 60, airborne: true });
  });
});
