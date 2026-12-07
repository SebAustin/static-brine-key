import { Group } from 'three';
import type { Outfit, ProtagonistState } from '../sim';
import type { Look } from './character-rig';
import { codeBuiltModels, type ModelSource, type Person } from './models';

/**
 * Rosa's four outfits. Each must read differently at a glance, because a change of clothes is how
 * she makes a Witness's description stale: silhouette changes (a hood, a long coat), not just colour.
 */
const ROSA = { skin: '#b5754a', hair: '#1d1a20', shoes: '#f4f1de' } as const;

export const OUTFIT_LOOKS: Readonly<Record<Outfit, Look>> = {
  'pink-jacket': { ...ROSA, hairStyle: 'bob', top: '#ff6b9a', garment: 'jacket', accent: '#f4f1de', bottom: '#2b3150' },
  'denim-jacket': { ...ROSA, hairStyle: 'bun', top: '#4a6fa5', garment: 'jacket', accent: '#1d1a20', bottom: '#1d1a20' },
  'black-hoodie': { ...ROSA, hairStyle: 'hood', top: '#26232b', garment: 'hoodie', accent: '#ff6b9a', bottom: '#5c5f6b', shoes: '#26232b' },
  'yellow-raincoat': { ...ROSA, hairStyle: 'bob', top: '#f2c230', garment: 'raincoat', accent: '#c99a12', bottom: '#2b3150', shoes: '#3b2a20' },
};

/** Rosa on foot, in whatever she is wearing, walking or running at the pace she moves. */
export interface ProtagonistModel {
  readonly root: Group;
  update(previous: ProtagonistState, current: ProtagonistState, alpha: number, frameSeconds: number): void;
}

/** How far her body's centre sits above her feet (the physics capsule's half-height). */
const CENTRE_HEIGHT = 0.9;

export function createProtagonistModel(models: ModelSource = codeBuiltModels): ProtagonistModel {
  const root = new Group();
  root.visible = false;
  const figures = new Map<Outfit, Person>();
  let shown: Person | null = null;

  const wear = (outfit: Outfit): Person => {
    let figure = figures.get(outfit);
    if (!figure) {
      figure = models.person(OUTFIT_LOOKS[outfit]);
      figures.set(outfit, figure);
    }
    if (figure !== shown) {
      if (shown) root.remove(shown.root);
      root.add(figure.root);
      shown = figure;
    }
    return figure;
  };

  return {
    root,
    update(previous, current, alpha, frameSeconds) {
      root.visible = current.mode === 'on-foot';
      if (current.mode !== 'on-foot') return;
      const figure = wear(current.outfit);
      const x = previous.position.x + (current.position.x - previous.position.x) * alpha;
      const y = previous.position.y + (current.position.y - previous.position.y) * alpha;
      const z = previous.position.z + (current.position.z - previous.position.z) * alpha;
      root.position.set(x, y - CENTRE_HEIGHT, z);
      root.rotation.y =
        previous.mode === current.mode ? previous.heading + (current.heading - previous.heading) * alpha : current.heading;
      figure.move({ speed: current.groundSpeed, seconds: frameSeconds, airborne: Math.abs(current.verticalSpeed) > 1.5 });
    },
  };
}
