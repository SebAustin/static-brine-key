import { CapsuleGeometry, Group, Mesh, MeshLambertMaterial, SphereGeometry, Vector3 } from 'three';
import type { Outfit, ProtagonistState } from '../sim';

/** Placeholder colours for each outfit (ticket 17 gives them real shapes). */
const OUTFIT_COLOURS: Record<Outfit, string> = {
  'pink-jacket': '#ff6b9a',
  'denim-jacket': '#4a6fa5',
  'black-hoodie': '#26232b',
  'yellow-raincoat': '#f2c230',
};

/** Rosa on foot: a placeholder figure (ticket 17 replaces it) in whatever she is wearing. */
export interface ProtagonistModel {
  readonly root: Group;
  update(previous: ProtagonistState, current: ProtagonistState, alpha: number): void;
}

export function createProtagonistModel(): ProtagonistModel {
  const root = new Group();
  const jacketMaterial = new MeshLambertMaterial({ color: OUTFIT_COLOURS['pink-jacket'] });
  const jacket = new Mesh(new CapsuleGeometry(0.33, 0.9, 4, 10), jacketMaterial);
  jacket.position.y = 0.9;
  const head = new Mesh(new SphereGeometry(0.2, 12, 10), new MeshLambertMaterial({ color: '#8d5524' }));
  head.position.y = 1.6;
  const hair = new Mesh(new SphereGeometry(0.22, 12, 10), new MeshLambertMaterial({ color: '#1d1a20' }));
  hair.position.set(0, 1.67, -0.04);
  root.add(jacket, head, hair);
  root.visible = false;
  const from = new Vector3();
  const to = new Vector3();

  return {
    root,
    update(previous, current, alpha) {
      root.visible = current.mode === 'on-foot';
      if (!root.visible) return;
      jacketMaterial.color.set(OUTFIT_COLOURS[current.outfit]);
      // The body's centre is above the ground; the model stands on its feet.
      from.set(previous.position.x, previous.position.y, previous.position.z);
      to.set(current.position.x, current.position.y, current.position.z);
      root.position.copy(from.lerp(to, alpha));
      root.position.y -= 0.9;
      root.rotation.y = previous.mode === current.mode ? previous.heading + (current.heading - previous.heading) * alpha : current.heading;
    },
  };
}
