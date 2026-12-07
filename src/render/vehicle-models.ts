import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Shape, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { VehicleType } from '../sim';
import { merge, part } from './kit';

/**
 * Brine Key's vehicles, modelled in code. Each car is a side profile (a silhouette drawn in units
 * of its physics box: z from tail -1 to nose +1, y from underside -1 up) extruded to its width,
 * with a narrower glasshouse on top. Profiles are data, so a test can check every model stays
 * within its collision box's length and no two types share a silhouette.
 */
export interface VehicleDesign {
  /** The painted lower body, tail to nose. */
  readonly body: readonly (readonly [number, number])[];
  /** The cabin and windows, drawn in glass. Empty for the scooter. */
  readonly cabin: readonly (readonly [number, number])[];
  /** Cabin width as a fraction of the body's. */
  readonly cabinWidth: number;
  /** Where the roof is, in the same units: a police light bar sits on it. */
  readonly roof: number;
  /** Where the driver sits (z) and how high their head comes (y). */
  readonly seat: { readonly z: number; readonly y: number };
}

export const VEHICLE_DESIGNS: Readonly<Record<Exclude<VehicleType, 'scooter'>, VehicleDesign>> = {
  // Rosa's hatchback: short nose, tall rounded glasshouse, chopped tail.
  hatchback: {
    body: [[-1, -1], [1, -1], [1, 0.15], [0.6, 0.85], [-0.95, 1], [-1, 0.6]],
    cabin: [[-0.95, 0.95], [0.5, 0.85], [0.12, 2.25], [-0.82, 2.3]],
    cabinWidth: 0.86,
    roof: 2.3,
    seat: { z: -0.15, y: 1.95 },
  },
  // The muscle car: a long bonnet, a low fastback roof pushed to the rear, a ducktail.
  muscle: {
    body: [[-1, -1], [1, -1], [1, 0.3], [0.92, 0.65], [-0.9, 0.85], [-1, 1.05]],
    cabin: [[-0.7, 0.82], [0.2, 0.75], [-0.05, 1.95], [-0.48, 1.95]],
    cabinWidth: 0.82,
    roof: 1.95,
    seat: { z: -0.3, y: 1.7 },
  },
  // The van: a blunt cab-forward box with a raked windscreen.
  van: {
    body: [[-1, -1], [1, -1], [1, 0.1], [0.92, 1], [-1, 1]],
    cabin: [[-1, 0.98], [0.9, 0.98], [0.7, 1.55], [-1, 1.55]],
    cabinWidth: 0.98,
    roof: 1.55,
    seat: { z: 0.55, y: 1.3 },
  },
  // The police cruiser: a squared-off three-box sedan.
  cruiser: {
    body: [[-1, -1], [1, -1], [1, 0.3], [0.85, 0.6], [-0.88, 0.65], [-1, 0.4]],
    cabin: [[-0.62, 0.62], [0.42, 0.6], [0.14, 1.9], [-0.46, 1.9]],
    cabinWidth: 0.84,
    roof: 1.9,
    seat: { z: -0.05, y: 1.65 },
  },
};

const TRIM = '#1f2128';
const CHROME = '#c9d1d9';

/** An outline extruded across the car: x is the width, y up, z forward. */
function extrude(points: readonly (readonly [number, number])[], h: { x: number; y: number; z: number }, width: number): BufferGeometry {
  const shape = new Shape();
  points.forEach(([z, y], i) => (i === 0 ? shape.moveTo(z * h.z, y * h.y) : shape.lineTo(z * h.z, y * h.y)));
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  // The outline was drawn in the (z, y) plane: turn it so it runs along the car, then centre it.
  geometry.rotateY(-Math.PI / 2);
  geometry.translate(width / 2, 0, 0);
  return geometry;
}

/** A painted roof panel over the glasshouse, so the cabin reads as windows under a roof. */
function withRoof(body: BufferGeometry, design: VehicleDesign, h: { x: number; y: number; z: number }): BufferGeometry {
  const top = Math.max(...design.cabin.map(([, y]) => y));
  const zs = design.cabin.filter(([, y]) => y >= top - 0.06).map(([z]) => z);
  const length = (Math.max(...zs) - Math.min(...zs)) * h.z + 0.12;
  const roof = new BoxGeometry(h.x * 2 * design.cabinWidth + 0.04, 0.07, length)
    .toNonIndexed()
    .translate(0, top * h.y, ((Math.max(...zs) + Math.min(...zs)) / 2) * h.z);
  const merged = mergeGeometries([body, roof], false);
  if (!merged) throw new Error('Could not add the roof');
  return merged;
}

export interface VehicleGeometry {
  /** Recoloured with the paint (and darkened by damage). */
  readonly paint: BufferGeometry;
  /** Vertex-coloured fixed parts: bumpers, trim, police livery. */
  readonly trim: BufferGeometry;
  readonly glass: BufferGeometry;
  /** Headlights (warm) and tail lights (red), drawn glowing. */
  readonly headlights: BufferGeometry;
  readonly tailLights: BufferGeometry;
  readonly roof: number;
  readonly seat: { readonly z: number; readonly y: number };
}

const box = new BoxGeometry(1, 1, 1);
const cylinder = new CylinderGeometry(0.5, 0.5, 1, 10);

function carGeometry(type: Exclude<VehicleType, 'scooter'>, h: { x: number; y: number; z: number }, police: boolean): VehicleGeometry {
  const design = VEHICLE_DESIGNS[type];
  const paint = withRoof(extrude(design.body, h, h.x * 2), design, h);
  const glass = extrude(design.cabin, h, h.x * 2 * design.cabinWidth);
  const nose = h.z;
  const trimParts = [
    // Bumpers, front and rear, and a dark sill along each side.
    part(box, TRIM, { at: [0, -h.y * 0.55, nose + 0.04], scale: [h.x * 2.04, h.y * 0.5, 0.14] }),
    part(box, TRIM, { at: [0, -h.y * 0.55, -nose - 0.04], scale: [h.x * 2.04, h.y * 0.5, 0.14] }),
    part(box, TRIM, { at: [0, -h.y * 0.88, 0], scale: [h.x * 2.02, h.y * 0.24, h.z * 1.7] }),
    // A grille.
    part(box, type === 'muscle' ? CHROME : '#2c2f38', { at: [0, h.y * 0.05, nose + 0.01], scale: [h.x * 0.9, h.y * 0.4, 0.06] }),
  ];
  if (type === 'muscle') {
    // Twin racing stripes over the bonnet, a bonnet scoop, and a rear spoiler.
    trimParts.push(
      part(box, '#f4f1de', { at: [-h.x * 0.18, h.y * 0.72, nose * 0.45], rotate: [-0.12, 0, 0], scale: [h.x * 0.16, 0.02, h.z * 0.95] }),
      part(box, '#f4f1de', { at: [h.x * 0.18, h.y * 0.72, nose * 0.45], rotate: [-0.12, 0, 0], scale: [h.x * 0.16, 0.02, h.z * 0.95] }),
      part(box, TRIM, { at: [0, h.y * 0.85, nose * 0.4], scale: [h.x * 0.5, h.y * 0.25, h.z * 0.3] }),
      part(box, TRIM, { at: [0, h.y * 1.35, -nose * 0.93], scale: [h.x * 1.9, 0.06, h.z * 0.14] }),
      part(box, TRIM, { at: [-h.x * 0.7, h.y * 1.15, -nose * 0.93], scale: [0.06, h.y * 0.4, 0.1] }),
      part(box, TRIM, { at: [h.x * 0.7, h.y * 1.15, -nose * 0.93], scale: [0.06, h.y * 0.4, 0.1] }),
    );
  }
  if (type === 'van') {
    // A side door seam and a roof rack.
    trimParts.push(
      part(box, TRIM, { at: [h.x * 1.005, h.y * 0.1, -h.z * 0.1], scale: [0.02, h.y * 1.7, 0.05] }),
      part(box, TRIM, { at: [-h.x * 1.005, h.y * 0.1, -h.z * 0.1], scale: [0.02, h.y * 1.7, 0.05] }),
      part(box, '#3b3e47', { at: [0, h.y * 1.62, -h.z * 0.2], scale: [h.x * 1.6, 0.08, h.z * 1.1] }),
    );
  }
  if (police) {
    // White doors on the black-and-white livery, and a push bar on the nose.
    trimParts.push(
      part(box, '#f1f1ee', { at: [0, h.y * 0.05, -h.z * 0.05], scale: [h.x * 2.02, h.y * 1.0, h.z * 0.95] }),
      part(box, '#111216', { at: [0, -h.y * 0.25, nose + 0.18], scale: [h.x * 1.3, h.y * 0.9, 0.12] }),
    );
  }
  const lamp = (side: number, front: boolean) =>
    part(box, front ? '#fff2c4' : '#ff2a4a', {
      at: [side * h.x * 0.66, h.y * (front ? 0.3 : 0.55), front ? nose + 0.03 : -nose - 0.03],
      scale: [h.x * 0.4, h.y * 0.26, 0.06],
    });
  return {
    paint,
    trim: merge(trimParts),
    glass,
    headlights: merge([lamp(-1, true), lamp(1, true)]),
    tailLights: merge([lamp(-1, false), lamp(1, false)]),
    roof: design.roof * h.y,
    seat: { z: design.seat.z * h.z, y: design.seat.y * h.y },
  };
}

/** The scooter: a step-through frame, a leg shield, a saddle, handlebars and a round headlamp. */
function scooterGeometry(h: { x: number; y: number; z: number }): VehicleGeometry {
  const paint = merge([
    part(box, '#ffffff', { at: [0, -h.y * 0.35, -h.z * 0.05], scale: [h.x * 1.2, h.y * 0.5, h.z * 1.5] }),
    part(box, '#ffffff', { at: [0, h.y * 0.55, h.z * 0.62], rotate: [-0.25, 0, 0], scale: [h.x * 1.5, h.y * 2.1, 0.12] }),
    part(box, '#ffffff', { at: [0, h.y * 0.25, -h.z * 0.6], scale: [h.x * 1.6, h.y * 1.1, h.z * 0.6] }),
  ]);
  const trim = merge([
    part(box, '#2b2622', { at: [0, h.y * 0.95, -h.z * 0.45], scale: [h.x * 1.1, h.y * 0.3, h.z * 0.75] }),
    part(cylinder, TRIM, { at: [0, h.y * 1.55, h.z * 0.66], rotate: [0, 0, Math.PI / 2], scale: [0.07, h.x * 2.6, 0.07] }),
    part(cylinder, CHROME, { at: [0, h.y * 1.05, h.z * 0.72], rotate: [-0.25, 0, 0], scale: [0.08, h.y * 1.4, 0.08] }),
  ]);
  return {
    paint,
    trim,
    glass: part(box, '#9fd8ff', { at: [0, h.y * 1.95, h.z * 0.62], rotate: [-0.4, 0, 0], scale: [h.x * 1.2, h.y * 0.6, 0.04] }),
    headlights: part(cylinder, '#fff2c4', { at: [0, h.y * 1.2, h.z * 0.72], rotate: [Math.PI / 2, 0, 0], scale: [0.2, 0.08, 0.2] }),
    tailLights: part(box, '#ff2a4a', { at: [0, h.y * 0.55, -h.z * 0.92], scale: [h.x * 0.8, 0.1, 0.05] }),
    roof: h.y * 2,
    seat: { z: -h.z * 0.3, y: h.y * 3.3 },
  };
}

const cache = new Map<string, VehicleGeometry>();

/** The shared geometry for one vehicle type (and livery): built once, reused by every car of it. */
export function vehicleGeometry(type: VehicleType, h: { x: number; y: number; z: number }, police: boolean): VehicleGeometry {
  const key = `${type}|${police}`;
  let geometry = cache.get(key);
  if (!geometry) {
    geometry = type === 'scooter' ? scooterGeometry(h) : carGeometry(type, h, police);
    cache.set(key, geometry);
  }
  return geometry;
}
