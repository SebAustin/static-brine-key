import { AdditiveBlending, Mesh, type MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { createJobBeacons } from '../../src/render/job-beacons';
import type { Snapshot } from '../../src/sim';

/** Just the parts of a snapshot the beacons read. */
const night = (offers: readonly { id: number; x: number; z: number }[]): Snapshot =>
  ({ jobOffers: offers.map((o) => ({ id: o.id, marker: { x: o.x, z: o.z } })), job: null }) as unknown as Snapshot;

describe('Job beams', () => {
  it('are drawn as light, so they stay bright at night and show through fog and haze', () => {
    const beacons = createJobBeacons();
    beacons.update(night([{ id: 1, x: 10, z: 20 }]), 0);
    const materials: MeshBasicMaterial[] = [];
    beacons.root.traverse((node) => {
      if (node instanceof Mesh) materials.push(node.material as MeshBasicMaterial);
    });
    expect(materials.length).toBeGreaterThan(0);
    materials.forEach((material) => {
      // Tone mapping would dull them to grey on a dark street; fog would hide them across the District.
      expect(material.toneMapped).toBe(false);
      expect(material.fog).toBe(false);
      expect(material.blending).toBe(AdditiveBlending);
      expect(material.opacity).toBeGreaterThanOrEqual(0.4);
    });
    beacons.dispose();
  });

  it('stand over each offered Job and go when the offer does', () => {
    const beacons = createJobBeacons();
    const beams = (): number => {
      let count = 0;
      beacons.root.traverse((node) => {
        if (node instanceof Mesh && node.visible && node.parent?.visible !== false) count++;
      });
      return count;
    };
    beacons.update(night([]), 0);
    const none = beams();
    beacons.update(night([{ id: 1, x: 10, z: 20 }, { id: 2, x: -30, z: 5 }]), 0);
    expect(beams()).toBe(none + 2);
    beacons.update(night([{ id: 2, x: -30, z: 5 }]), 0);
    expect(beams()).toBe(none + 1);
    beacons.dispose();
  });
});
