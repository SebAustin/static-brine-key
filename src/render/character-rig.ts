import { BoxGeometry, CylinderGeometry, Group, IcosahedronGeometry, Mesh, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { merge, part } from './kit';
import { toonPainted } from './toon';

/**
 * Brine Key's people: low-poly figures on a jointed rig (hips, shoulders, elbows, knees) animated
 * in code. `gaitPose` turns how fast someone is moving into joint angles, so walking, running and
 * sitting at the wheel are one pure, testable function rather than imported animation clips.
 */
export interface Pose {
  /** Thigh swing forward (+) or back (-), radians, left then right. */
  readonly hip: readonly [number, number];
  /** Knee bend (shin back), radians. */
  readonly knee: readonly [number, number];
  /** Upper-arm swing forward (+) or back (-). */
  readonly shoulder: readonly [number, number];
  /** Elbow bend (forearm forward). */
  readonly elbow: readonly [number, number];
  /** How far the body rises at each step, metres. */
  readonly bob: number;
  /** Forward lean of the upper body, radians. */
  readonly lean: number;
}

/** Above this speed (m/s) someone is moving at all; above RUN_FROM they start to run. */
const MOVING_FROM = 0.25;
const RUN_FROM = 2.4;
const RUN_FULL = 4.4;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Metres covered in one full stride cycle (two steps): longer at a run. */
export function strideLength(speed: number): number {
  const run = clamp01((speed - RUN_FROM) / (RUN_FULL - RUN_FROM));
  return 1.4 + run * 1.2;
}

/** The pose `phase` radians into a stride at `speed` m/s. */
export function gaitPose(phase: number, speed: number): Pose {
  if (!(speed > MOVING_FROM)) {
    // Standing: arms relaxed, a touch of bend.
    return { hip: [0, 0], knee: [0.05, 0.05], shoulder: [0, 0], elbow: [0.15, 0.15], bob: 0, lean: 0 };
  }
  const walk = clamp01(speed / 1.6);
  const run = clamp01((speed - RUN_FROM) / (RUN_FULL - RUN_FROM));
  const swing = Math.sin(phase);
  const hipAmp = 0.42 * walk + 0.28 * run;
  // A knee bends most while its leg swings forward (when the hip angle is rising).
  const kneeAmp = 0.55 + 0.75 * run;
  const kneeL = 0.08 + kneeAmp * Math.max(0, Math.cos(phase));
  const kneeR = 0.08 + kneeAmp * Math.max(0, -Math.cos(phase));
  // Arms swing against the legs; runners pump them with the elbows bent.
  const armAmp = 0.35 * walk + 0.35 * run;
  const elbow = 0.2 + 1.0 * run;
  return {
    hip: [hipAmp * swing, -hipAmp * swing],
    knee: [kneeL, kneeR],
    shoulder: [-armAmp * swing, armAmp * swing],
    elbow: [elbow, elbow],
    bob: Math.abs(swing) * (0.025 + 0.05 * run),
    lean: 0.06 * walk + 0.22 * run,
  };
}

/** Sitting at the wheel: thighs forward, shins down, hands on the wheel. */
export const SEATED: Pose = { hip: [1.45, 1.45], knee: [1.45, 1.45], shoulder: [1.0, 1.0], elbow: [0.5, 0.5], bob: 0, lean: -0.1 };

/** The phase after covering `metres` at `speed`: one full cycle per stride length. */
export function advancePhase(phase: number, metres: number, speed: number): number {
  return (phase + (metres / strideLength(speed)) * Math.PI * 2) % (Math.PI * 2);
}

export type HairStyle = 'short' | 'bob' | 'bun' | 'hood' | 'cap' | 'police-cap' | 'bald';
export type Garment = 'jacket' | 'hoodie' | 'raincoat' | 'shirt' | 'uniform';

export interface Look {
  readonly skin: string;
  readonly hair: string;
  readonly hairStyle: HairStyle;
  readonly top: string;
  readonly garment: Garment;
  readonly bottom: string;
  readonly shoes: string;
  /** A second colour: a collar, a stripe, a badge. */
  readonly accent: string;
}

/** Body proportions in metres. */
const HIP_HEIGHT = 0.92;
const HEAD = { y: 0.78, halfHeight: 0.14 } as const;
/** From the soles to the top of the head (hair and hats aside). */
export const HEAD_TOP = HIP_HEIGHT + HEAD.y + HEAD.halfHeight;
const SHOULDER = { x: 0.25, y: 0.53 } as const;
const LEG = { x: 0.1, y: -0.05, thigh: 0.43, shin: 0.4 } as const;
const ARM = { upper: 0.3, fore: 0.27 } as const;

const box = new BoxGeometry(1, 1, 1);
const limb = new CylinderGeometry(0.5, 0.42, 1, 7);
const torsoShape = new CylinderGeometry(0.5, 0.4, 1, 8);
const head = new IcosahedronGeometry(1, 1);

function hairParts(look: Look): BufferGeometry[] {
  const at = HEAD.y;
  switch (look.hairStyle) {
    case 'bald':
      return [];
    case 'short':
      return [part(head, look.hair, { at: [0, at + 0.035, -0.015], scale: [0.14, 0.1, 0.14] })];
    case 'bob':
      return [
        part(head, look.hair, { at: [0, at + 0.03, -0.02], scale: [0.15, 0.12, 0.15] }),
        part(box, look.hair, { at: [0, at - 0.05, -0.05], scale: [0.28, 0.16, 0.18] }),
      ];
    case 'bun':
      return [
        part(head, look.hair, { at: [0, at + 0.035, -0.015], scale: [0.14, 0.1, 0.14] }),
        part(head, look.hair, { at: [0, at + 0.1, -0.11], scale: [0.065, 0.065, 0.065] }),
      ];
    case 'hood':
      return [part(head, look.top, { at: [0, at + 0.01, -0.03], scale: [0.165, 0.16, 0.17] })];
    case 'cap':
      return [
        part(head, look.accent, { at: [0, at + 0.05, -0.01], scale: [0.145, 0.08, 0.145] }),
        part(box, look.accent, { at: [0, at + 0.05, 0.12], scale: [0.2, 0.025, 0.12] }),
      ];
    case 'police-cap':
      return [
        part(limb, look.top, { at: [0, at + 0.1, 0], scale: [0.3, 0.09, 0.3] }),
        part(box, '#111216', { at: [0, at + 0.06, 0.13], scale: [0.22, 0.02, 0.1] }),
        part(box, '#e9c46a', { at: [0, at + 0.11, 0.15], scale: [0.05, 0.04, 0.01] }),
      ];
  }
}

/** Pelvis, torso, neck, head and hair: the parts that move with the hips. */
function bodyGeometry(look: Look): BufferGeometry {
  const parts = [
    part(box, look.bottom, { at: [0, 0, 0], scale: [0.34, 0.2, 0.21] }),
    part(torsoShape, look.top, { at: [0, 0.33, 0], scale: [0.44, 0.52, 0.26] }),
    part(limb, look.skin, { at: [0, 0.64, 0], scale: [0.1, 0.08, 0.1] }),
    part(head, look.skin, { at: [0, HEAD.y, 0.01], scale: [0.125, HEAD.halfHeight, 0.13] }),
    ...hairParts(look),
  ];
  switch (look.garment) {
    case 'jacket':
      // An open jacket: a T-shirt panel down the front and a turned-up collar.
      parts.push(
        part(box, look.accent, { at: [0, 0.33, 0.125], scale: [0.14, 0.44, 0.02] }),
        part(box, look.top, { at: [0, 0.6, -0.02], scale: [0.3, 0.08, 0.2] }),
      );
      break;
    case 'hoodie':
      parts.push(part(box, look.accent, { at: [0, 0.2, 0.13], scale: [0.24, 0.12, 0.02] }));
      break;
    case 'raincoat':
      // A long coat that hangs over the thighs, with a belt.
      parts.push(
        part(box, look.top, { at: [0, -0.2, 0], scale: [0.4, 0.42, 0.26] }),
        part(box, look.accent, { at: [0, 0.1, 0], scale: [0.42, 0.05, 0.27] }),
      );
      break;
    case 'uniform':
      // A badge and a duty belt.
      parts.push(
        part(box, '#e9c46a', { at: [-0.1, 0.45, 0.13], scale: [0.05, 0.06, 0.02] }),
        part(box, '#111216', { at: [0, 0.08, 0], scale: [0.4, 0.06, 0.25] }),
      );
      break;
    case 'shirt':
      parts.push(part(box, look.accent, { at: [0, 0.58, 0.1], scale: [0.16, 0.06, 0.05] }));
      break;
  }
  return merge(parts);
}

const sleeve = (look: Look): string => (look.garment === 'shirt' ? look.skin : look.top);

const cache = new Map<string, BufferGeometry>();
function cached(key: string, build: () => BufferGeometry): BufferGeometry {
  let geometry = cache.get(key);
  if (!geometry) {
    geometry = build();
    cache.set(key, geometry);
  }
  return geometry;
}

/** A look's identity: two looks with the same key are drawn identically. */
export function lookKey(look: Look): string {
  return [look.skin, look.hair, look.hairStyle, look.top, look.garment, look.bottom, look.shoes, look.accent].join('|');
}

export interface Character {
  readonly root: Group;
  /** Put the figure in `pose`. */
  pose(pose: Pose): void;
}

/** A figure in `look`, feet at the origin, facing +z. Geometry is shared between identical looks. */
export function createCharacter(look: Look): Character {
  const key = lookKey(look);
  const material = toonPainted();
  const body = new Mesh(cached(`body|${key}`, () => bodyGeometry(look)), material);
  const upperArm = cached(`upper|${key}`, () => merge([part(limb, look.top, { at: [0, -ARM.upper / 2, 0], scale: [0.12, ARM.upper, 0.12] })]));
  const foreArm = cached(`fore|${key}`, () =>
    merge([
      part(limb, sleeve(look), { at: [0, -ARM.fore / 2, 0], scale: [0.1, ARM.fore, 0.1] }),
      part(head, look.skin, { at: [0, -ARM.fore - 0.03, 0.01], scale: [0.05, 0.06, 0.05] }),
    ]),
  );
  const thigh = cached(`thigh|${key}`, () =>
    merge([part(limb, look.garment === 'raincoat' ? look.top : look.bottom, { at: [0, -LEG.thigh / 2, 0], scale: [0.17, LEG.thigh, 0.17] })]),
  );
  const shin = cached(`shin|${key}`, () =>
    merge([
      part(limb, look.bottom, { at: [0, -LEG.shin / 2, 0], scale: [0.14, LEG.shin, 0.14] }),
      part(box, look.shoes, { at: [0, -LEG.shin - 0.01, 0.04], scale: [0.12, 0.09, 0.26] }),
    ]),
  );

  const hips = new Group();
  hips.position.y = HIP_HEIGHT;
  const torso = new Group();
  torso.add(body);
  hips.add(torso);
  const limbPair = (upper: BufferGeometry, lower: BufferGeometry, x: number, y: number, length: number) =>
    [-1, 1].map((side) => {
      const joint = new Group();
      joint.position.set(side * x, y, 0);
      const bend = new Group();
      bend.position.y = -length;
      joint.add(new Mesh(upper, material));
      bend.add(new Mesh(lower, material));
      joint.add(bend);
      return { joint, bend };
    });
  const arms = limbPair(upperArm, foreArm, SHOULDER.x, SHOULDER.y, ARM.upper);
  const legs = limbPair(thigh, shin, LEG.x, LEG.y, LEG.thigh);
  arms.forEach((arm) => torso.add(arm.joint));
  legs.forEach((leg) => hips.add(leg.joint));
  const root = new Group();
  root.add(hips);

  return {
    root,
    pose(p) {
      hips.position.y = HIP_HEIGHT + p.bob;
      torso.rotation.x = p.lean;
      [0, 1].forEach((i) => {
        // Rotating about x by a negative angle swings a hanging limb toward +z (forward).
        legs[i]!.joint.rotation.x = -p.hip[i]!;
        legs[i]!.bend.rotation.x = p.knee[i]!;
        arms[i]!.joint.rotation.x = -p.shoulder[i]!;
        arms[i]!.bend.rotation.x = -p.elbow[i]!;
      });
    },
  };
}

/**
 * A figure frozen in `pose` as one merged mesh: the whole person costs a single draw call. Used
 * where limbs needn't move (a driver at the wheel) or can't be seen moving (someone far away).
 * Shared between identical looks in the same pose (`poseName` names the pose for the cache).
 */
export function bakedFigure(look: Look, pose: Pose, poseName: string): Mesh {
  const geometry = cached(`baked|${poseName}|${lookKey(look)}`, () => {
    const figure = createCharacter(look);
    figure.pose(pose);
    figure.root.updateMatrixWorld(true);
    const parts: BufferGeometry[] = [];
    figure.root.traverse((node) => {
      if (node instanceof Mesh) parts.push((node.geometry as BufferGeometry).clone().applyMatrix4(node.matrixWorld));
    });
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    if (!merged) throw new Error('Could not merge the figure');
    return merged;
  });
  return new Mesh(geometry, toonPainted());
}

/** A figure sitting at the wheel, baked: a driver never moves their limbs. */
export function seatedFigure(look: Look): Mesh {
  return bakedFigure(look, SEATED, 'seated');
}

/** Mid-stride, for someone too far away for their legs to be seen moving. */
export const FAR_POSE: Pose = gaitPose(Math.PI / 2, 1.4);
/** Standing still. */
export const STANDING: Pose = gaitPose(0, 0);
