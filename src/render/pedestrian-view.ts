import { Group } from 'three';
import { TICK_SECONDS, type PedestrianView } from '../sim';
import type { Garment, HairStyle, Look } from './character-rig';
import { codeBuiltModels, type ModelSource, type Person } from './models';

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

interface Walker {
  readonly person: Person;
  /** Holds the person; placed, turned and leaned as they move. */
  readonly root: Group;
  /** Smoothed speed, so one jerky tick doesn't flick the legs. */
  speed: number;
}

/** Draws pedestrians; adds and removes figures as people come and go around the Protagonist. */
export function createPedestrianLayer(models: ModelSource = codeBuiltModels): PedestrianLayer {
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
          const person = models.person(lookFor(p.id), (p.id * 1.7) % (Math.PI * 2));
          const holder = new Group();
          // Turn to face the way they go first, then lean: so a lean is always forward.
          holder.rotation.order = 'YXZ';
          holder.add(person.root);
          walker = { person, root: holder, speed: 0 };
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
        walker.person.move({ speed: walker.speed, seconds: frameSeconds, distance });
      });
      walkers.forEach((walker, id) => {
        if (seen.has(id)) return;
        root.remove(walker.root);
        walker.person.dispose();
        walkers.delete(id);
      });
    },
  };
}
