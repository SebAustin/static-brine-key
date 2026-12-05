import type { District } from '../sim';

export interface MapProjection {
  /** Canvas pixels per metre. */
  readonly scale: number;
  toMap(x: number, z: number): { x: number; y: number };
}

/**
 * Projects the island onto a canvas, seen from above with north (+z) up. In a right-handed,
 * y-up world that puts +x on the left. The island is centred and scaled to fit without stretching.
 */
export function mapProjection(bounds: { halfX: number; halfZ: number }, width: number, height: number): MapProjection {
  const scale = Math.min(width / (bounds.halfX * 2), height / (bounds.halfZ * 2));
  const cx = width / 2;
  const cy = height / 2;
  return {
    scale,
    toMap: (x, z) => ({ x: cx - x * scale, y: cy - z * scale }),
  };
}

/** Canvas rotation (clockwise from up) for an arrow showing a heading (0 faces +z). */
export function arrowAngle(heading: number): number {
  return -heading;
}

const LABELS: Record<District, string> = {
  marina: 'Marina',
  'motel-strip': 'Motel Strip',
  causeway: 'Causeway',
  backroads: 'Backroads',
};

export function districtLabel(district: District | null): string {
  return district ? LABELS[district] : '';
}
