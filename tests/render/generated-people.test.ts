import { AnimationClip, BoxGeometry, Mesh, MeshBasicMaterial, Object3D } from 'three';
import { describe, expect, test } from 'vitest';
import { HEAD_TOP, lookKey } from '../../src/render/character-rig';
import { GENERATED_PEOPLE, STANDARD_STATURE, gaitWeights, generatedPerson, loadGeneratedPeople, loadPeople, type PersonAsset } from '../../src/render/generated-people';
import { lookFor, WARDROBE } from '../../src/render/pedestrian-view';
import { codeBuiltModels } from '../../src/render/models';
import { OUTFIT_LOOKS } from '../../src/render/protagonist-model';
import { Box3 } from 'three';

const asset = (height = 3.4): PersonAsset => {
  const figure = new Object3D();
  const body = new Mesh(new BoxGeometry(1, height, 0.5), new MeshBasicMaterial());
  body.position.y = height / 2 + 5;
  figure.add(body);
  return { figure, clips: { walk: new AnimationClip('walk', 1, []), idle: new AnimationClip('idle', 1, []) }, turn: 0 };
};

describe('gaitWeights', () => {
  test('someone standing still is all idle', () => {
    expect(gaitWeights(0)).toEqual({ idle: 1, walk: 0, run: 0 });
    expect(gaitWeights(Number.NaN)).toEqual({ idle: 1, walk: 0, run: 0 });
  });

  test('a walking pace is all walk, a sprint all run', () => {
    expect(gaitWeights(1.6)).toEqual({ idle: 0, walk: 1, run: 0 });
    expect(gaitWeights(6)).toEqual({ idle: 0, walk: 0, run: 1 });
  });

  test('the shares always sum to one', () => {
    for (let speed = 0; speed < 7; speed += 0.13) {
      const { idle, walk, run } = gaitWeights(speed);
      expect(idle + walk + run).toBeCloseTo(1, 9);
      expect(Math.min(idle, walk, run)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('generatedPerson', () => {
  test('stands a person tall with their feet at the origin, whatever size the file is', () => {
    const person = generatedPerson(asset());
    person.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(person.root);
    expect(box.min.y).toBeCloseTo(0, 5);
    expect(box.max.y).toBeCloseTo(HEAD_TOP, 5);
  });

  test('moves without a run clip, and far away, without throwing', () => {
    const person = generatedPerson(asset(), 2);
    expect(() => {
      person.move({ speed: 5, seconds: 1 / 60 });
      person.move({ speed: 0, seconds: 1 / 60, distance: 200 });
      person.dispose();
    }).not.toThrow();
  });

  test('each person gets their own copy of the figure', () => {
    const shared = asset();
    expect(generatedPerson(shared).root).not.toBe(generatedPerson(shared).root);
    expect(shared.figure.parent).toBeNull();
  });
});

describe('loadGeneratedPeople', () => {
  const rosa = { looks: [OUTFIT_LOOKS['pink-jacket'], OUTFIT_LOOKS['denim-jacket']], url: 'rosa.glb', turn: 0 };

  test('a loaded person stands in for their Look and nobody else', async () => {
    const models = await loadGeneratedPeople(codeBuiltModels, () => {}, [rosa], async () => asset());
    expect(models).not.toBe(codeBuiltModels);
    const generated = models.person(OUTFIT_LOOKS['denim-jacket']);
    expect(generated.root.getObjectByProperty('type', 'Mesh')?.parent?.parent?.scale.y).toBeCloseTo(HEAD_TOP / 3.4, 5);
    expect(models.person(OUTFIT_LOOKS['black-hoodie']).root.getObjectByProperty('type', 'Mesh')?.parent?.parent?.scale.y).not.toBeCloseTo(HEAD_TOP / 3.4, 5);
    expect(lookKey(OUTFIT_LOOKS['black-hoodie'])).not.toBe(lookKey(OUTFIT_LOOKS['denim-jacket']));
    expect(models.vehicle).toBe(codeBuiltModels.vehicle);
  });

  test('a person that fails to load is reported and the base source is kept', async () => {
    const reports: string[] = [];
    const models = await loadGeneratedPeople(codeBuiltModels, (message) => reports.push(message), [rosa], async () => {
      throw new Error('404');
    });
    expect(models).toBe(codeBuiltModels);
    expect(reports).toEqual(['Generated person not used (rosa.glb): 404']);
  });
});

describe('loadPeople', () => {
  test('people still on their way when patience runs out are left out, and the rest are used', async () => {
    const quick = { looks: [OUTFIT_LOOKS['pink-jacket']], url: 'quick.glb', turn: 0 };
    const slow = { looks: [OUTFIT_LOOKS['black-hoodie']], url: 'slow.glb', turn: 0 };
    let giveUp = (): void => {};
    const patience = new Promise<void>((resolve) => (giveUp = resolve));
    const dressing = loadPeople(() => {}, [quick, slow], (person) => (person === quick ? Promise.resolve(asset()) : new Promise(() => {})), patience);
    await Promise.resolve();
    giveUp();
    const models = (await dressing)(codeBuiltModels);
    // A generated person stands in a holder scaled to their stature; a code-built one is drawn at its own size.
    const generated = (look: (typeof quick.looks)[number]): boolean => Math.abs((models.person(look).root.children[0]?.children[0]?.scale.y ?? 0) - HEAD_TOP / 3.4) < 1e-6;
    expect(generated(quick.looks[0]!)).toBe(true);
    expect(generated(slow.looks[0]!)).toBe(false);
  });
});

describe('a generated person given bad numbers', () => {
  test('a speed or frame time that is not a number does not poison the blend', () => {
    const person = generatedPerson(asset());
    person.move({ speed: Number.NaN, seconds: Number.NaN });
    person.move({ speed: 5, seconds: Number.POSITIVE_INFINITY });
    expect(() => person.move({ speed: 1.4, seconds: 1 / 60 })).not.toThrow();
  });
});

describe('the generated cast', () => {
  const keys = GENERATED_PEOPLE.flatMap((person) => person.looks.map(lookKey));

  test('every outfit of Rosa and every Look in the wardrobe has a generated person', () => {
    for (const look of Object.values(OUTFIT_LOOKS)) expect(keys).toContain(lookKey(look));
    for (let slot = 0; slot < WARDROBE; slot++) expect(keys).toContain(lookKey(lookFor(slot)));
  });

  test('no Look is claimed by two people', () => {
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('people with neighbouring ids are different people', () => {
    const who = (id: number): string | undefined => GENERATED_PEOPLE.find((person) => person.looks.some((look) => lookKey(look) === lookKey(lookFor(id))))?.url;
    for (let id = 0; id < WARDROBE; id++) expect(who(id)).not.toBe(who(id + 1));
  });

  test('a taller person is drawn taller', () => {
    const height = (stature: number): number => {
      const person = generatedPerson({ ...asset(), stature });
      person.root.updateMatrixWorld(true);
      return new Box3().setFromObject(person.root).max.y;
    };
    expect(height(STANDARD_STATURE)).toBeCloseTo(HEAD_TOP, 5);
    expect(height(1.87)).toBeCloseTo((HEAD_TOP * 1.87) / STANDARD_STATURE, 5);
  });
});
