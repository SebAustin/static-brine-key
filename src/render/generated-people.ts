import { AnimationMixer, Box3, Group, LoopRepeat, SkinnedMesh, type AnimationAction, type AnimationClip, type Object3D } from 'three';
import { clone as cloneRigged } from 'three/addons/utils/SkeletonUtils.js';
import { HEAD_TOP, lookKey, type Look } from './character-rig';
import { isDetailShed, type ModelSource, type Person } from './models';
import type { Outfit } from '../sim';
import { lookFor, WARDROBE } from './pedestrian-view';
import { farOff } from './people';
import { OUTFIT_LOOKS } from './protagonist-model';

/**
 * People from generated model files (see ASSETS.md): a textured figure on a skeleton, with clips
 * for standing, walking and running, standing in for the code-built figure of one Look. The clips
 * are blended by how fast the person is moving and played at the pace of their feet, so a
 * generated person walks and runs under the same simulation as a code-built one.
 */
export type Gait = 'idle' | 'walk' | 'run';

const GAITS: readonly Gait[] = ['idle', 'walk', 'run'];

/** One generated person as loaded: the figure, and a clip for each gait it has. */
export interface PersonAsset {
  /** The figure as the file has it (any size); it is fitted to a person's height here. */
  readonly figure: Object3D;
  readonly clips: Readonly<Partial<Record<Gait, AnimationClip>>>;
  /** Turn about the vertical, radians, that brings the file's figure to face +z. */
  readonly turn: number;
  /** How tall they stand, metres; someone of STANDARD_STATURE is as tall as a code-built person. */
  readonly stature?: number;
}

/** The stature, metres, that is drawn HEAD_TOP tall: the height the island's doors, cars and camera are built round. */
export const STANDARD_STATURE = 1.7;

/**
 * Ground speed, m/s, at which each moving clip's planted foot neither slides nor skates when played
 * at its own rate: a stroll and a sprint (measured by scripts/view-generated-person.ts).
 */
const CLIP_SPEED: Readonly<Record<Exclude<Gait, 'idle'>, number>> = { walk: 0.7, run: 7.1 };
/** How far from its own rate a clip may be played before it stops looking like walking or running. */
const WALK_RATE = { min: 0.5, max: 2.2 } as const;
const RUN_RATE = { min: 0.55, max: 1.3 } as const;
/** Below MOVING_FROM someone is standing; between RUN_FROM and RUN_FULL a walk becomes a run. */
const MOVING_FROM = 0.25;
const WALK_FULL = 0.9;
const RUN_FROM = 2;
const RUN_FULL = 4;
/** How quickly one gait gives way to another, per second. */
const BLEND_RATE = 8;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** How much of each gait someone moving at `speed` m/s shows; the three always sum to one. */
export function gaitWeights(speed: number): Readonly<Record<Gait, number>> {
  if (!(speed > MOVING_FROM)) return { idle: 1, walk: 0, run: 0 };
  const moving = clamp01((speed - MOVING_FROM) / (WALK_FULL - MOVING_FROM));
  const run = clamp01((speed - RUN_FROM) / (RUN_FULL - RUN_FROM));
  return { idle: 1 - moving, walk: moving * (1 - run), run: moving * run };
}

/** How an asset is scaled and lifted to stand at its stature with its feet on the ground. */
interface Fit {
  readonly scale: number;
  readonly lift: number;
}
const fits = new WeakMap<PersonAsset, Fit>();

/** Measured once per asset: a skinned mesh's bounds are found a vertex at a time. */
function fitOf(asset: PersonAsset): Fit {
  let fit = fits.get(asset);
  if (!fit) {
    asset.figure.updateMatrixWorld(true);
    const box = new Box3().setFromObject(asset.figure);
    const height = box.max.y - box.min.y;
    if (!(height > 0)) throw new Error('A generated person has no height');
    const scale = (HEAD_TOP / height) * ((asset.stature ?? STANDARD_STATURE) / STANDARD_STATURE);
    fit = { scale, lift: -box.min.y * scale };
    fits.set(asset, fit);
  }
  return fit;
}

/** A figure's own copy of the asset, standing at its stature with its feet at the origin, facing +z. */
function fitted(asset: PersonAsset): Group {
  const { scale, lift } = fitOf(asset);
  const figure = cloneRigged(asset.figure);
  figure.rotation.y = asset.turn;
  const holder = new Group();
  holder.add(figure);
  holder.scale.setScalar(scale);
  holder.position.y = lift;
  const root = new Group();
  root.add(holder);
  return root;
}

/** A generated person, animated by how they move. `stride` offsets their gait, so a crowd doesn't walk in step. */
export function generatedPerson(asset: PersonAsset, stride = 0): Person {
  const root = fitted(asset);
  const mixer = new AnimationMixer(root);
  const actions: Partial<Record<Gait, AnimationAction>> = {};
  for (const gait of GAITS) {
    const clip = asset.clips[gait];
    if (!clip) continue;
    const action = mixer.clipAction(clip).setLoop(LoopRepeat, Infinity).play();
    action.time = (stride / (Math.PI * 2)) * clip.duration;
    action.setEffectiveWeight(gait === 'idle' ? 1 : 0);
    actions[gait] = action;
  }
  const shown: Record<Gait, number> = { idle: 1, walk: 0, run: 0 };
  let distant = false;

  return {
    root,
    move(motion) {
      // A speed or a frame time that is not a number would stay in the blend for good.
      const speed = Number.isFinite(motion.speed) ? Math.max(0, motion.speed) : 0;
      const seconds = Number.isFinite(motion.seconds) ? Math.max(0, motion.seconds) : 0;
      // Far away, limbs can't be seen moving: the figure holds its pose and its clips are not advanced.
      distant = farOff(distant, motion.distance ?? 0);
      if (distant) return;
      const wanted = gaitWeights(speed);
      // A gait with no clip of its own gives its share to the nearest one that has.
      const share: Record<Gait, number> = { ...wanted };
      if (!actions.run) {
        share.walk += share.run;
        share.run = 0;
      }
      if (!actions.idle) {
        share.walk += share.idle;
        share.idle = 0;
      }
      const ease = 1 - Math.exp(-BLEND_RATE * seconds);
      for (const gait of GAITS) {
        shown[gait] += (share[gait] - shown[gait]) * ease;
        actions[gait]?.setEffectiveWeight(shown[gait]);
      }
      // Feet keep pace with the ground: a clip plays faster the faster she moves.
      const rate = (clipSpeed: number, limits: { min: number; max: number }): number =>
        Math.min(limits.max, Math.max(limits.min, speed / clipSpeed));
      actions.walk?.setEffectiveTimeScale(rate(CLIP_SPEED.walk, WALK_RATE));
      actions.run?.setEffectiveTimeScale(rate(CLIP_SPEED.run, RUN_RATE));
      mixer.update(seconds);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      // The mesh and its texture are the asset's, shared by everyone drawn from it; the skeleton is this person's.
      root.traverse((part) => {
        if (part instanceof SkinnedMesh) part.skeleton.dispose();
      });
    },
  };
}

/**
 * A generated person who gives way to `plain` (the code-built figure of the same Look) once the
 * machine is found too slow for them: a skinned figure of thousands of triangles is what a machine
 * drawing in software feels most.
 */
function sheddable(generated: Person, plain: () => Person): Person {
  const root = new Group();
  root.add(generated.root);
  let shown = generated;
  return {
    root,
    move(motion) {
      if (shown === generated && isDetailShed()) {
        root.remove(generated.root);
        generated.dispose();
        shown = plain();
        root.add(shown.root);
      }
      shown.move(motion);
    },
    dispose() {
      shown.dispose();
    },
  };
}

/** A ModelSource whose people in the given Looks are generated; everyone and everything else comes from `base`. */
export function withGeneratedPeople(base: ModelSource, people: ReadonlyMap<string, PersonAsset>): ModelSource {
  return {
    ...base,
    person(look: Look, stride?: number) {
      const asset = people.get(lookKey(look));
      if (!asset || isDetailShed()) return base.person(look, stride);
      return sheddable(generatedPerson(asset, stride), () => base.person(look, stride));
    },
  };
}

/** A generated person on disk: the Looks it stands in for, and where its file is. */
export interface GeneratedPerson {
  readonly looks: readonly Look[];
  readonly url: string;
  /** Turn about the vertical, radians, that brings the file's figure to face +z. */
  readonly turn: number;
  /** How tall they stand, metres (see PersonAsset). */
  readonly stature?: number;
}

const file = (name: string): string => `/models/people/${name}.glb`;

/** Rosa in each outfit: the same woman, so a change of clothes is all that changes. */
const ROSA: readonly GeneratedPerson[] = (Object.keys(OUTFIT_LOOKS) as Outfit[]).map((outfit) => ({
  looks: [OUTFIT_LOOKS[outfit]],
  url: file(`rosa-${outfit}`),
  turn: 0,
}));

/** The island's locals: [file name, stature in metres]. */
const LOCALS: readonly (readonly [string, number])[] = [
  ['man-yellow-shirt', 1.78],
  ['woman-teal-top', 1.65],
  ['man-orange-shirt', 1.86],
  ['woman-lavender-cardigan', 1.6],
  ['man-navy-polo', 1.75],
  ['woman-green-blouse', 1.68],
  ['man-grey-hoodie', 1.73],
  ['man-white-shirt', 1.8],
];

/**
 * The generated people the game ships (see ASSETS.md). Their files hold clips named idle, walk and
 * run. The locals share out the wardrobe's Looks in turn, so people with neighbouring ids differ.
 */
export const GENERATED_PEOPLE: readonly GeneratedPerson[] = [
  ...ROSA,
  ...LOCALS.map(([name, stature], index) => ({
    looks: Array.from({ length: WARDROBE }, (_, slot) => slot)
      .filter((slot) => slot % LOCALS.length === index)
      .map((slot) => lookFor(slot)),
    url: file(name),
    turn: 0,
    stature,
  })),
];

async function fetchPerson(person: GeneratedPerson): Promise<PersonAsset> {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().loadAsync(person.url);
  const clips: Partial<Record<Gait, AnimationClip>> = {};
  for (const gait of GAITS) {
    const clip = gltf.animations.find((candidate) => candidate.name === gait);
    if (clip) clips[gait] = clip;
  }
  if (!clips.walk) throw new Error('no clip named walk');
  gltf.scene.traverse((part) => {
    part.castShadow = true;
  });
  return {
    figure: gltf.scene,
    clips,
    turn: person.turn,
    ...(person.stature === undefined ? {} : { stature: person.stature }),
  };
}

/** Puts the generated people that loaded in front of a source's own. */
export type Dress = (base: ModelSource) => ModelSource;

/**
 * Loads the generated people, each file on its own: one that fails is reported, and one still on
 * its way when `giveUp` settles is left out, so a slow connection gets the people that arrived and
 * the code-built figure for the rest. `people` and `fetch` are there for tests.
 */
export async function loadPeople(
  report: (message: string) => void = console.warn,
  people: readonly GeneratedPerson[] = GENERATED_PEOPLE,
  fetch: (person: GeneratedPerson) => Promise<PersonAsset> = fetchPerson,
  giveUp: Promise<unknown> = new Promise(() => {}),
): Promise<Dress> {
  const loaded = new Map<string, PersonAsset>();
  let open = true;
  const all = Promise.all(
    people.map(async (person) => {
      try {
        const asset = await fetch(person);
        if (!open) return;
        for (const look of person.looks) loaded.set(lookKey(look), asset);
      } catch (error) {
        report(`Generated person not used (${person.url}): ${error instanceof Error ? error.message : String(error)}`);
      }
    }),
  );
  await Promise.race([all, giveUp]);
  open = false;
  return (base) => (loaded.size > 0 ? withGeneratedPeople(base, loaded) : base);
}

/** `base` with every generated person that loads standing in for their Looks. */
export async function loadGeneratedPeople(
  base: ModelSource,
  report: (message: string) => void = console.warn,
  people: readonly GeneratedPerson[] = GENERATED_PEOPLE,
  fetch: (person: GeneratedPerson) => Promise<PersonAsset> = fetchPerson,
): Promise<ModelSource> {
  return (await loadPeople(report, people, fetch))(base);
}
