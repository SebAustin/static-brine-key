import { Group } from 'three';
import { TICK_SECONDS, type PedestrianView } from '../sim';
import { Mesh } from 'three';
import { advancePhase, bakedFigure, createCharacter, FAR_POSE, gaitPose, STANDING, type Character, type Garment, type HairStyle, type Look } from './character-rig';

/**
 * Brine Key's locals. Each person's look is picked from their id, so the same person keeps the same
 * clothes while they are around; walk and run cycles follow how fast they actually move.
 */
const SKIN = ['#5c3317', '#8d5524', '#b5754a', '#c68642', '#e0ac69', '#f1c27d'];
const HAIR = ['#1d1a20', '#3b2a20', '#6f4e37', '#c9a66b', '#a7a9ac', '#b5452f'];
const TOPS = ['#e9c46a', '#94d2bd', '#f4a261', '#a8dadc', '#cdb4db', '#ffd6a5', '#90be6d', '#e76f51', '#f4f1de', '#3d5a80'];
const BOTTOMS = ['#2b3150', '#1d1a20', '#5c5f6b', '#d4a373', '#3a5a40', '#e9e2d0'];
const SHOES = ['#f4f1de', '#1d1a20', '#6c584c', '#e76f51'];
const STYLES: readonly HairStyle[] = ['short', 'short', 'bob', 'bun', 'cap', 'bald'];
const GARMENTS: readonly Garment[] = ['shirt', 'shirt', 'jacket', 'hoodie', 'shirt'];

/** A stable pick from `list` for person `id` (different multipliers so the choices don't move together). */
const pick = <T,>(list: readonly T[], id: number, salt: number): T => list[(id * salt + (id >> 3)) % list.length]!;

/**
 * How many distinct looks the island's locals wear. Ids keep counting up through a Night; without a
 * fixed wardrobe every new person would be a new look, and the per-look geometry cache would grow
 * all Night. 32 is more than are ever on screen at once, and every one of them is different.
 */
export const WARDROBE = 32;

export function lookFor(id: number): Look {
  const n = Math.abs(Math.trunc(id)) % WARDROBE;
  return {
    skin: pick(SKIN, n, 7),
    hair: pick(HAIR, n, 5),
    hairStyle: pick(STYLES, n, 11),
    top: pick(TOPS, n, 3),
    garment: pick(GARMENTS, n, 13),
    bottom: pick(BOTTOMS, n, 17),
    shoes: pick(SHOES, n, 19),
    accent: pick(TOPS, n + 4, 3),
  };
}

export interface PedestrianLayer {
  readonly root: Group;
  /** `viewer` is where the camera's subject is: people far from it are drawn more cheaply. */
  update(previous: readonly PedestrianView[], current: readonly PedestrianView[], alpha: number, frameSeconds: number, viewer?: { x: number; z: number }): void;
}

/**
 * Beyond FAR_FROM metres a person is drawn as one baked mesh (1 draw call) instead of the full
 * jointed rig (9); they come back to the rig inside NEAR_AGAIN. The gap stops a person on the
 * boundary flickering between the two.
 */
const FAR_FROM = 40;
const NEAR_AGAIN = 35;
/** A far person moving faster than this (m/s) is shown mid-stride, slower standing. */
const MOVING = 0.4;

interface Walker {
  readonly figure: Character;
  /** The same person baked, shown when they are far away: mid-stride, or standing still. */
  readonly far: { readonly walking: Mesh; readonly standing: Mesh };
  /** The figure showing now: the rig, or one of the baked poses. */
  shown: import('three').Object3D;
  /** Which of the two is showing. */
  distant: boolean;
  /** Holds whichever of the two is showing; placed and turned as the person moves. */
  readonly root: Group;
  phase: number;
  /** Smoothed speed, so one jerky tick doesn't flick the legs. */
  speed: number;
}

/** Draws pedestrians; adds and removes figures as people come and go around the Protagonist. */
export function createPedestrianLayer(): PedestrianLayer {
  const root = new Group();
  const walkers = new Map<number, Walker>();
  return {
    root,
    update(previous, current, alpha, frameSeconds, viewer) {
      const before = new Map(previous.map((p) => [p.id, p]));
      const seen = new Set<number>();
      current.forEach((p) => {
        seen.add(p.id);
        let walker = walkers.get(p.id);
        if (!walker) {
          const look = lookFor(p.id);
          const figure = createCharacter(look);
          const far = { walking: bakedFigure(look, FAR_POSE, 'far'), standing: bakedFigure(look, STANDING, 'standing') };
          const holder = new Group();
          // Turn to face the way they go first, then lean: so a lean is always forward.
          holder.rotation.order = 'YXZ';
          holder.add(figure.root);
          walker = { figure, far, shown: figure.root, distant: false, root: holder, phase: (p.id * 1.7) % (Math.PI * 2), speed: 0 };
          walkers.set(p.id, walker);
          root.add(holder);
        }
        const from = before.get(p.id) ?? p;
        const x = from.position.x + (p.position.x - from.position.x) * alpha;
        const z = from.position.z + (p.position.z - from.position.z) * alpha;
        walker.root.position.set(x, 0, z);
        walker.root.rotation.y = p.heading;
        // A fleeing pedestrian crouches and leans into the run.
        walker.root.rotation.x = p.fleeing ? 0.35 : 0;

        // Their speed is how far they moved in the last simulation tick.
        const tickSpeed = Math.hypot(p.position.x - from.position.x, p.position.z - from.position.z) / TICK_SECONDS;
        walker.speed += (tickSpeed - walker.speed) * Math.min(1, frameSeconds * 8);
        const distance = viewer ? Math.hypot(x - viewer.x, z - viewer.z) : 0;
        walker.distant = walker.distant ? distance > NEAR_AGAIN : distance > FAR_FROM;
        const show = !walker.distant ? walker.figure.root : walker.speed > MOVING ? walker.far.walking : walker.far.standing;
        if (show !== walker.shown) {
          walker.root.remove(walker.shown);
          walker.root.add(show);
          walker.shown = show;
        }
        if (walker.distant) return;
        walker.phase = advancePhase(walker.phase, walker.speed * frameSeconds, walker.speed);
        walker.figure.pose(gaitPose(walker.phase, walker.speed));
      });
      walkers.forEach((walker, id) => {
        if (seen.has(id)) return;
        root.remove(walker.root);
        walkers.delete(id);
      });
    },
  };
}
