/**
 * Shrink a generated model file for the web: its textures are resized to at most `--size` pixels a
 * side (default 1024) and re-encoded as JPEG, and vertex data the game does not use (tangents) is
 * dropped. Geometry, skeleton and animation are untouched.
 *
 *   pnpm tsx scripts/shrink-model.ts in.glb out.glb [--size 1024] [--quality 82] [--drop-orm]
 *
 * `--drop-orm` also removes the metallic-roughness map (the game sets its own finish) and the picture behind it.
 *
 * Needs ffmpeg on the PATH (it does the resizing).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (name: string, fallback: number): number => {
  const at = args.indexOf(name);
  return at >= 0 ? Number(args[at + 1]) : fallback;
};
const [input, output] = args.filter((arg, i) => !arg.startsWith('--') && !(args[i - 1]?.startsWith('--') && args[i - 1] !== '--drop-orm'));
if (!input || !output) throw new Error('Usage: pnpm tsx scripts/shrink-model.ts in.glb out.glb [--size 1024] [--quality 82]');
const size = flag('--size', 1024);
const dropOrm = args.includes('--drop-orm');
// ffmpeg's JPEG scale runs 2 (best) to 31; map a 1 to 100 quality onto it.
const quality = Math.round(2 + ((100 - flag('--quality', 82)) / 100) * 29);

interface View {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
  target?: number;
}
interface Gltf {
  buffers: { byteLength: number }[];
  bufferViews: View[];
  accessors: { bufferView?: number }[];
  images?: { bufferView?: number; mimeType?: string }[];
  textures?: { source?: number }[];
  materials?: { pbrMetallicRoughness?: { metallicRoughnessTexture?: { index: number }; baseColorTexture?: { index: number } }; normalTexture?: { index: number } }[];
  meshes?: { primitives: { attributes: Record<string, number> }[] }[];
}

const file = readFileSync(input);
if (file.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${input} is not a binary glTF file`);
const jsonLength = file.readUInt32LE(12);
const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8')) as Gltf;
const bin = file.subarray(20 + jsonLength + 8);

// Drop tangents: nothing in the game reads them, and they are a quarter of a skinned mesh's vertex data.
const unused = new Set<number>();
for (const mesh of gltf.meshes ?? []) {
  for (const primitive of mesh.primitives) {
    const tangent = primitive.attributes['TANGENT'];
    if (tangent === undefined) continue;
    const view = gltf.accessors[tangent]?.bufferView;
    delete primitive.attributes['TANGENT'];
    // Only a view no other accessor shares can go.
    if (view !== undefined && gltf.accessors.filter((accessor) => accessor.bufferView === view).length === 1) unused.add(view);
  }
}

/** Drop the metallic-roughness picture: its texture, its image, and the references that shift. */
if (dropOrm) {
  const orm = new Set<number>();
  for (const material of gltf.materials ?? []) {
    const index = material.pbrMetallicRoughness?.metallicRoughnessTexture?.index;
    if (index !== undefined) orm.add(index);
    delete material.pbrMetallicRoughness?.metallicRoughnessTexture;
  }
  const textures = gltf.textures ?? [];
  const images = gltf.images ?? [];
  const goneImages = new Set([...orm].map((texture) => textures[texture]?.source).filter((source): source is number => source !== undefined));
  for (const image of goneImages) {
    const view = images[image]?.bufferView;
    if (view !== undefined) unused.add(view);
  }
  const textureMap = new Map<number, number>();
  const imageMap = new Map<number, number>();
  gltf.images = images.filter((_, index) => (goneImages.has(index) ? false : (imageMap.set(index, imageMap.size), true)));
  gltf.textures = textures.filter((_, index) => (orm.has(index) ? false : (textureMap.set(index, textureMap.size), true)));
  for (const texture of gltf.textures) if (texture.source !== undefined) texture.source = imageMap.get(texture.source) ?? texture.source;
  for (const material of gltf.materials ?? []) {
    const base = material.pbrMetallicRoughness?.baseColorTexture;
    if (base) base.index = textureMap.get(base.index) ?? base.index;
    if (material.normalTexture) material.normalTexture.index = textureMap.get(material.normalTexture.index) ?? material.normalTexture.index;
  }
}

const work = mkdtempSync(join(tmpdir(), 'shrink-'));
const chunks: Buffer[] = [];
let offset = 0;
try {
  gltf.bufferViews.forEach((view, index) => {
    let data: Buffer = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const image = gltf.images?.find((candidate) => candidate.bufferView === index);
    if (unused.has(index)) data = Buffer.alloc(0);
    else if (image) {
      const from = join(work, `in-${index}`);
      const to = join(work, `out-${index}.jpg`);
      writeFileSync(from, data);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', from, '-vf', `scale='min(${size},iw)':-2`, '-q:v', String(quality), to]);
      data = readFileSync(to);
      image.mimeType = 'image/jpeg';
    }
    view.byteOffset = offset;
    view.byteLength = data.length;
    // Views start on a four-byte boundary.
    const padded = Buffer.alloc(Math.ceil(data.length / 4) * 4);
    data.copy(padded);
    chunks.push(padded);
    offset += padded.length;
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}
gltf.buffers[0]!.byteLength = offset;

let json = Buffer.from(JSON.stringify(gltf), 'utf8');
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const header = Buffer.alloc(12);
header.write('glTF', 0, 'ascii');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + json.length + 8 + offset, 8);
const chunkHeader = (length: number, type: string): Buffer => {
  const head = Buffer.alloc(8);
  head.writeUInt32LE(length, 0);
  head.write(type, 4, 'ascii');
  return head;
};
writeFileSync(output, Buffer.concat([header, chunkHeader(json.length, 'JSON'), json, chunkHeader(offset, 'BIN\0'), ...chunks]));
console.log(`${input}: ${file.length} bytes -> ${output}: ${12 + 16 + json.length + offset} bytes`);
