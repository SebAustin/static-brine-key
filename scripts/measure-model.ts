/**
 * Read a generated vehicle shell and print what `GENERATED_BODIES` needs to know about it: which
 * way it faces, where its modelled wheels are, and its profile (to pick the window sill and top).
 *
 *   pnpm tsx scripts/measure-model.ts public/models/van.glb
 *
 * Lengths are in the file's units, with the car turned nose to +z, as the fit expects.
 */
import { readFileSync } from 'node:fs';
import type { BufferGeometry } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const path = process.argv[2];
if (!path) throw new Error('Usage: pnpm tsx scripts/measure-model.ts <file.glb>');
/** The file with its pictures left out: Node cannot decode them, and the shape is all that is measured. */
function withoutPictures(file: Buffer): ArrayBuffer {
  const length = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + length).toString('utf8')) as Record<string, unknown>;
  if (!json['images']) return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  delete json['images'];
  delete json['textures'];
  delete json['samplers'];
  json['materials'] = [{ name: 'plain' }];
  let text = Buffer.from(JSON.stringify(json), 'utf8');
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const rest = file.subarray(20 + length);
  const header = Buffer.alloc(20);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + text.length + rest.length, 8);
  header.writeUInt32LE(text.length, 12);
  header.write('JSON', 16, 'ascii');
  const out = Buffer.concat([header, text, rest]);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
}

const file = readFileSync(path);
const gltf = await new GLTFLoader().parseAsync(withoutPictures(file), '');
let geometry: BufferGeometry | null = null;
gltf.scene.traverse((node) => {
  const mesh = node as { isMesh?: boolean; geometry?: BufferGeometry };
  if (!geometry && mesh.isMesh && mesh.geometry) geometry = mesh.geometry;
});
if (!geometry) throw new Error('No mesh in the file');
const raw = (geometry as BufferGeometry).getAttribute('position');
const size = (axis: 0 | 2): number => {
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < raw.count; i++) {
    const v = axis === 0 ? raw.getX(i) : raw.getZ(i);
    low = Math.min(low, v);
    high = Math.max(high, v);
  }
  return high - low;
};
const alongX = size(0) > size(2);
// Turn the long axis to z; the sign is settled below.
let points: [number, number, number][] = [];
for (let i = 0; i < raw.count; i++) points.push(alongX ? [-raw.getZ(i), raw.getY(i), raw.getX(i)] : [raw.getX(i), raw.getY(i), raw.getZ(i)]);
const range = (axis: 0 | 1 | 2) => [Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis]))] as const;
let [tail, nose] = range(2);
const [bottom, top] = range(1);
// The cabin sits towards the tail: the nose is the end further from the middle of the tall part.
const tall = points.filter((p) => p[1] > bottom + (top - bottom) * 0.85).map((p) => p[2]);
const cabin = (Math.min(...tall) + Math.max(...tall)) / 2;
const flipped = cabin - tail > nose - cabin;
if (flipped) {
  points = points.map(([x, y, z]) => [-x, y, -z]);
  [tail, nose] = range(2);
}
const forward = `${flipped ? '-' : ''}${alongX ? 'x' : 'z'}`;
const f = (n: number) => n.toFixed(3);
console.log(`file ${path}: ${file.byteLength} bytes, ${raw.count} corners`);
console.log(`forward: '${forward}'   length ${f(nose - tail)}  bottom ${f(bottom)}  top ${f(top)}`);

// Wheels: the lowest things on the flanks.
const cut = bottom + (top - bottom) * 0.1;
for (const [name, keep] of [['front', (z: number) => z > 0], ['rear', (z: number) => z < 0]] as const) {
  const low = points.filter(([x, y, z]) => keep(z) && y < cut && Math.abs(x) > 0.1);
  const zs = low.map((p) => p[2]);
  const xs = low.map((p) => Math.abs(p[0]));
  const half = (Math.max(...zs) - Math.min(...zs)) / 2;
  const depth = cut - bottom;
  const radius = (half * half + depth * depth) / (2 * depth);
  console.log(`${name} wheel: z ${f((Math.max(...zs) + Math.min(...zs)) / 2)}  y ${f(bottom + radius)}  radius ${f(radius)}  |x| ${f(Math.min(...xs))}..${f(Math.max(...xs))}`);
}

// Profile along the car: the roof line, and how wide the body is.
const BANDS = 25;
const roof = Array<number>(BANDS).fill(-Infinity);
const wide = Array<number>(BANDS).fill(0);
for (const [x, y, z] of points) {
  const band = Math.min(BANDS - 1, Math.floor(((z - tail) / (nose - tail)) * BANDS));
  roof[band] = Math.max(roof[band]!, y);
  wide[band] = Math.max(wide[band]!, Math.abs(x));
}
console.log(`along z, tail ${f(tail)} to nose ${f(nose)} in ${BANDS} bands:`);
console.log(`  roof y     ${roof.map((v) => v.toFixed(2)).join(' ')}`);
console.log(`  half width ${wide.map((v) => v.toFixed(2)).join(' ')}`);
// Half width by height: where it starts to narrow is the window sill.
const LEVELS = 16;
const widthAt = Array<number>(LEVELS).fill(0);
const sorted: number[][] = Array.from({ length: LEVELS }, () => []);
for (const [x, y] of points) sorted[Math.min(LEVELS - 1, Math.floor(((y - bottom) / (top - bottom)) * LEVELS))]!.push(Math.abs(x));
// The 90th percentile, so a mirror does not count as the body.
sorted.forEach((xs, i) => (widthAt[i] = xs.sort((a, b) => a - b)[Math.floor(xs.length * 0.9)] ?? 0));
console.log(`by height, bottom to top, step ${f((top - bottom) / LEVELS)}:`);
console.log(`  y          ${widthAt.map((_, i) => (bottom + ((i + 0.5) * (top - bottom)) / LEVELS).toFixed(2)).join(' ')}`);
console.log(`  half width ${widthAt.map((v) => v.toFixed(2)).join(' ')}`);
