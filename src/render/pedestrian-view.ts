import { CapsuleGeometry, Group, Mesh, MeshLambertMaterial, SphereGeometry } from 'three';
import type { PedestrianView } from '../sim';

/** Placeholder people (ticket 17 replaces them), each in a jacket colour chosen from their id. */
const JACKETS = ['#e9c46a', '#94d2bd', '#f4a261', '#a8dadc', '#cdb4db', '#ffd6a5', '#90be6d'];
const SKIN = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#5c3317'];

const body = new CapsuleGeometry(0.28, 0.85, 4, 8);
const head = new SphereGeometry(0.18, 10, 8);

export interface PedestrianLayer {
  readonly root: Group;
  update(previous: readonly PedestrianView[], current: readonly PedestrianView[], alpha: number): void;
}

function createFigure(id: number): Group {
  const figure = new Group();
  const torso = new Mesh(body, new MeshLambertMaterial({ color: JACKETS[id % JACKETS.length] ?? '#e9c46a' }));
  torso.position.y = 0.85;
  const face = new Mesh(head, new MeshLambertMaterial({ color: SKIN[(id * 7) % SKIN.length] ?? '#c68642' }));
  face.position.y = 1.5;
  figure.add(torso, face);
  return figure;
}

/** Draws pedestrians; adds and removes figures as people come and go around the Protagonist. */
export function createPedestrianLayer(): PedestrianLayer {
  const root = new Group();
  const figures = new Map<number, Group>();
  return {
    root,
    update(previous, current, alpha) {
      const before = new Map(previous.map((p) => [p.id, p]));
      const seen = new Set<number>();
      current.forEach((p) => {
        seen.add(p.id);
        let figure = figures.get(p.id);
        if (!figure) {
          figure = createFigure(p.id);
          figures.set(p.id, figure);
          root.add(figure);
        }
        const from = before.get(p.id) ?? p;
        figure.position.set(
          from.position.x + (p.position.x - from.position.x) * alpha,
          0,
          from.position.z + (p.position.z - from.position.z) * alpha,
        );
        figure.rotation.y = p.heading;
        // A fleeing pedestrian crouches and leans into the run.
        figure.rotation.x = p.fleeing ? 0.35 : 0;
      });
      figures.forEach((figure, id) => {
        if (seen.has(id)) return;
        root.remove(figure);
        figures.delete(id);
      });
    },
  };
}
