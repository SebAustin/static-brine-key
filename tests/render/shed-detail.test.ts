import { AnimationClip, BoxGeometry, Mesh, MeshBasicMaterial, Object3D } from 'three';
import { expect, test } from 'vitest';
import { lookKey } from '../../src/render/character-rig';
import { withGeneratedPeople, type PersonAsset } from '../../src/render/generated-people';
import { codeBuiltModels, isDetailShed, shedDetail, type Person } from '../../src/render/models';
import { OUTFIT_LOOKS } from '../../src/render/protagonist-model';

// Shedding lasts for the visit, so this has a file (and a module instance) to itself.
test('once the machine is found slow, generated people give way to code-built ones', () => {
  const figure = new Object3D();
  figure.add(new Mesh(new BoxGeometry(1, 3, 1), new MeshBasicMaterial()));
  const asset: PersonAsset = { figure, clips: { walk: new AnimationClip('walk', 1, []) }, turn: 0 };
  const look = OUTFIT_LOOKS['pink-jacket'];
  const plain: Person[] = [];
  const base = {
    ...codeBuiltModels,
    person: (...args: Parameters<typeof codeBuiltModels.person>): Person => {
      const person = codeBuiltModels.person(...args);
      plain.push(person);
      return person;
    },
  };
  const models = withGeneratedPeople(base, new Map([[lookKey(look), asset]]));

  // Someone already on screen, drawn generated.
  const walking = models.person(look);
  const generated = walking.root.children[0];
  walking.move({ speed: 1.4, seconds: 1 / 60 });
  expect(plain).toHaveLength(0);
  expect(walking.root.children[0]).toBe(generated);

  shedDetail();
  expect(isDetailShed()).toBe(true);

  // They swap to the code-built figure, in the same root, the next time they move.
  walking.move({ speed: 1.4, seconds: 1 / 60 });
  expect(plain).toHaveLength(1);
  expect(walking.root.children).toEqual([plain[0]!.root]);
  // Anyone new is code-built from the start.
  expect(models.person(look)).toBe(plain[1]);
});
