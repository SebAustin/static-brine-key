import { Group, type Object3D } from 'three';
import { advancePhase, bakedFigure, createCharacter, FAR_POSE, gaitPose, HEAD_TOP, SEATED, STANDING, type Look, type Pose } from './character-rig';
import type { Figure, Motion, Person } from './models';

/**
 * Beyond FAR_FROM metres a person is drawn as one baked mesh (1 draw call) instead of the full
 * jointed rig (9); they come back to the rig inside NEAR_AGAIN. The gap stops a person on the
 * boundary flickering between the two.
 */
export const FAR_FROM = 40;
export const NEAR_AGAIN = 35;
/** Faster than this (m/s), a far-off person is shown mid-stride rather than standing. */
export const MOVING = 0.4;

/** Whether a person `distance` metres off is far, given whether they were last frame (with hysteresis). */
export function farOff(wasFar: boolean, distance: number): boolean {
  return wasFar ? distance > NEAR_AGAIN : distance > FAR_FROM;
}

/** In the air (a jump, a drop off a kerb): legs tucked, arms out. */
const AIRBORNE: Pose = { hip: [0.6, 0.2], knee: [0.9, 0.5], shoulder: [0.4, 0.4], elbow: [0.6, 0.6], bob: 0, lean: 0.1 };

/**
 * A person built in code: the jointed rig, walking and running at the pace they move, and a baked
 * single mesh once they are far away.
 */
export function codeBuiltPerson(look: Look, stride = 0): Person {
  const rig = createCharacter(look);
  const far = { walking: bakedFigure(look, FAR_POSE, 'far'), standing: bakedFigure(look, STANDING, 'standing') };
  const root = new Group();
  root.add(rig.root);
  let shown: Object3D = rig.root;
  let distant = false;
  let phase = stride;

  const show = (figure: Object3D): void => {
    if (figure === shown) return;
    root.remove(shown);
    root.add(figure);
    shown = figure;
  };

  return {
    root,
    move({ speed, seconds, airborne = false, distance = 0 }) {
      distant = farOff(distant, distance);
      if (distant) {
        show(speed > MOVING ? far.walking : far.standing);
        return;
      }
      show(rig.root);
      phase = advancePhase(phase, speed * seconds, speed);
      rig.pose(airborne ? AIRBORNE : gaitPose(phase, speed));
    },
    // Geometry is cached per look and the material is shared: nothing belongs to this person alone.
    dispose() {},
  };
}

/** A driver at the wheel, baked (a driver never moves their limbs), head top at the origin. */
export function codeBuiltSeated(look: Look): Figure {
  const root = new Group();
  const figure = bakedFigure(look, SEATED, 'seated');
  figure.position.y = -HEAD_TOP;
  root.add(figure);
  return { root, dispose() {} };
}
