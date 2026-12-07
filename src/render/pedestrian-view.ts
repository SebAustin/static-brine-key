import { Group } from 'three';
import { TICK_SECONDS, type PedestrianView } from '../sim';
import { advancePhase, createCharacter, gaitPose, type Character, type Garment, type HairStyle, type Look } from './character-rig';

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

export function lookFor(id: number): Look {
  const n = Math.abs(Math.trunc(id));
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
  update(previous: readonly PedestrianView[], current: readonly PedestrianView[], alpha: number, frameSeconds: number): void;
}

interface Walker {
  readonly figure: Character;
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
    update(previous, current, alpha, frameSeconds) {
      const before = new Map(previous.map((p) => [p.id, p]));
      const seen = new Set<number>();
      current.forEach((p) => {
        seen.add(p.id);
        let walker = walkers.get(p.id);
        if (!walker) {
          walker = { figure: createCharacter(lookFor(p.id)), phase: (p.id * 1.7) % (Math.PI * 2), speed: 0 };
          walkers.set(p.id, walker);
          root.add(walker.figure.root);
        }
        const from = before.get(p.id) ?? p;
        const figure = walker.figure.root;
        figure.position.set(
          from.position.x + (p.position.x - from.position.x) * alpha,
          0,
          from.position.z + (p.position.z - from.position.z) * alpha,
        );
        figure.rotation.y = p.heading;
        // Their speed is how far they moved in the last simulation tick.
        const tickSpeed = Math.hypot(p.position.x - from.position.x, p.position.z - from.position.z) / TICK_SECONDS;
        walker.speed += (tickSpeed - walker.speed) * Math.min(1, frameSeconds * 8);
        walker.phase = advancePhase(walker.phase, walker.speed * frameSeconds, walker.speed);
        walker.figure.pose(gaitPose(walker.phase, walker.speed));
      });
      walkers.forEach((walker, id) => {
        if (seen.has(id)) return;
        root.remove(walker.figure.root);
        walkers.delete(id);
      });
    },
  };
}
