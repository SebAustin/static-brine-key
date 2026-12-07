import { AdditiveBlending, CylinderGeometry, Group, Mesh, MeshBasicMaterial, RingGeometry, type Object3D } from 'three';
import type { Snapshot } from '../sim';

/** The HUD's Job colour: offers and the current objective glow in it. */
const JOB_COLOUR = '#7ae582';
const BEAM_HEIGHT = 36;

export interface JobBeacons {
  readonly root: Group;
  update(snapshot: Snapshot, time: number): void;
  dispose(): void;
}

/**
 * Light beams that make Jobs findable from the street: a soft one over each offered marker, and a
 * brighter, pulsing one with a ground ring over the active objective. Presentation only.
 */
export function createJobBeacons(): JobBeacons {
  const root = new Group();
  const beamGeometry = new CylinderGeometry(0.7, 0.7, BEAM_HEIGHT, 16, 1, true);
  // Beams are light, not objects: they add to what is behind them, skip the tone mapping that
  // would dull them, and show through fog and haze, so a Job can be found from across the District.
  const light = { color: JOB_COLOUR, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, fog: false } as const;
  const offerMaterial = new MeshBasicMaterial({ ...light, opacity: 0.45 });
  const goalMaterial = new MeshBasicMaterial({ ...light, opacity: 0.7 });
  const ringMaterial = new MeshBasicMaterial({ ...light, opacity: 0.9 });

  const offers = new Map<number, Object3D>();
  const goal = new Group();
  const goalBeam = new Mesh(beamGeometry, goalMaterial);
  goalBeam.position.y = BEAM_HEIGHT / 2;
  const ring = new Mesh(new RingGeometry(4.2, 5, 40), ringMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.1;
  goal.add(goalBeam, ring);
  goal.visible = false;
  root.add(goal);

  const ringGeometry = ring.geometry;
  return {
    root,
    dispose() {
      [beamGeometry, ringGeometry].forEach((g) => g.dispose());
      [offerMaterial, goalMaterial, ringMaterial].forEach((m) => m.dispose());
    },
    update(snapshot, time) {
      const live = new Set(snapshot.jobOffers.map((o) => o.id));
      offers.forEach((beam, id) => {
        if (live.has(id)) return;
        root.remove(beam);
        offers.delete(id);
      });
      snapshot.jobOffers.forEach((o) => {
        if (offers.has(o.id)) return;
        const beam = new Mesh(beamGeometry, offerMaterial);
        beam.position.set(o.marker.x, BEAM_HEIGHT / 2, o.marker.z);
        offers.set(o.id, beam);
        root.add(beam);
      });

      const at = snapshot.job?.objective.at;
      goal.visible = at !== undefined;
      if (at) {
        goal.position.set(at.x, 0, at.z);
        const pulse = 1 + 0.08 * Math.sin(time * 4);
        ring.scale.set(pulse, pulse, 1);
      }
    },
  };
}
