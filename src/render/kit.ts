import { BufferAttribute, Color, Matrix4, Euler, Quaternion, Vector3, type BufferGeometry, type ColorRepresentation } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Low-poly model building: shapes are positioned, coloured per vertex and merged, so a whole
 * model (or every façade prop of one kind) is a single mesh drawn with one shared material.
 */
export interface Placement {
  readonly at?: readonly [number, number, number];
  readonly rotate?: readonly [number, number, number];
  readonly scale?: readonly [number, number, number];
}

const matrix = new Matrix4();
const position = new Vector3();
const quaternion = new Quaternion();
const euler = new Euler();
const size = new Vector3();
const colour = new Color();

/** A copy of `geometry`, moved into place and painted `paint` (as vertex colours). */
export function part(geometry: BufferGeometry, paint: ColorRepresentation, place: Placement = {}): BufferGeometry {
  const [x, y, z] = place.at ?? [0, 0, 0];
  const [rx, ry, rz] = place.rotate ?? [0, 0, 0];
  const [sx, sy, sz] = place.scale ?? [1, 1, 1];
  // Indexed and non-indexed shapes can't be merged together: make every part non-indexed.
  const shaped = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(
    matrix.compose(position.set(x, y, z), quaternion.setFromEuler(euler.set(rx, ry, rz)), size.set(sx, sy, sz)),
  );
  colour.set(paint);
  const count = shaped.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([colour.r, colour.g, colour.b], i * 3);
  shaped.setAttribute('color', new BufferAttribute(colours, 3));
  // Only position, normal and colour are used; dropping UVs lets any shapes merge.
  shaped.deleteAttribute('uv');
  return shaped;
}

/** All `parts` as one geometry. */
export function merge(parts: readonly BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries([...parts], false);
  if (!merged) throw new Error('Could not merge model parts');
  parts.forEach((p) => p.dispose());
  return merged;
}
