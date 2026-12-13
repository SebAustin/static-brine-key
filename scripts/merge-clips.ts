/**
 * Copy the animation clips of other model files into one, so a character ships as a single file:
 * one mesh, one texture, every clip. The files must share a skeleton (bones are matched by name).
 *
 *   pnpm tsx scripts/merge-clips.ts base.glb out.glb idle=idle.glb run=run.glb [--name walk]
 *
 * Each `name=file` adds that file's first clip under `name`; `--name` renames the base file's own clip.
 *
 * With `--retarget` the other files may be a different character on the same kind of skeleton: only
 * each bone's turning is copied (bone lengths stay the base character's own), and the hips' travel is
 * scaled to the base character's leg length.
 */
import { readFileSync, writeFileSync } from 'node:fs';

interface Accessor {
  bufferView?: number;
  [key: string]: unknown;
}
interface Sampler {
  input: number;
  output: number;
  interpolation?: string;
}
interface Channel {
  sampler: number;
  target: { node: number; path: string };
}
interface Animation {
  name?: string;
  samplers: Sampler[];
  channels: Channel[];
}
interface Gltf {
  buffers: { byteLength: number }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number }[];
  accessors: Accessor[];
  nodes: { name?: string; translation?: number[] }[];
  animations?: Animation[];
}

function read(path: string): { gltf: Gltf; bin: Buffer } {
  const file = readFileSync(path);
  if (file.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${path} is not a binary glTF file`);
  const jsonLength = file.readUInt32LE(12);
  return {
    gltf: JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8')) as Gltf,
    bin: file.subarray(20 + jsonLength + 8),
  };
}

const retarget = process.argv.includes('--retarget');
const args = process.argv.slice(2).filter((arg) => arg !== '--retarget');
const ROOT_BONE = 'Hips';
const FLOAT = 5126;
const nameAt = args.indexOf('--name');
const baseName = nameAt >= 0 ? args[nameAt + 1] : undefined;
const plain = args.filter((_, i) => nameAt < 0 || (i !== nameAt && i !== nameAt + 1));
const [basePath, outPath, ...extras] = plain;
if (!basePath || !outPath) throw new Error('Usage: pnpm tsx scripts/merge-clips.ts base.glb out.glb name=file.glb ... [--name walk]');

const base = read(basePath);
const chunks: Buffer[] = [base.bin.subarray(0, base.gltf.buffers[0]!.byteLength)];
let offset = Math.ceil(chunks[0]!.length / 4) * 4;
if (offset > chunks[0]!.length) chunks.push(Buffer.alloc(offset - chunks[0]!.length));
const nodeByName = new Map(base.gltf.nodes.map((node, index) => [node.name, index]));
if (baseName && base.gltf.animations?.[0]) base.gltf.animations[0].name = baseName;

for (const extra of extras) {
  const [name, path] = extra.split('=');
  if (!name || !path) throw new Error(`Expected name=file.glb, got ${extra}`);
  const from = read(path);
  const clip = from.gltf.animations?.[0];
  if (!clip) throw new Error(`${path} has no animation`);
  const accessorMap = new Map<number, number>();
  const hipsOf = (gltf: Gltf): number => gltf.nodes.find((node) => node.name === ROOT_BONE)?.translation?.[1] ?? 0;
  const legRatio = retarget && hipsOf(from.gltf) > 0 ? hipsOf(base.gltf) / hipsOf(from.gltf) : 1;
  const carry = (index: number, scale = 1): number => {
    const key = scale === 1 ? index : -1 - index;
    const known = accessorMap.get(key);
    if (known !== undefined) return known;
    const accessor = { ...from.gltf.accessors[index]! };
    const view = from.gltf.bufferViews[accessor.bufferView!]!;
    const start = (view.byteOffset ?? 0) + ((accessor.byteOffset as number | undefined) ?? 0);
    const width = { SCALAR: 1, VEC3: 3, VEC4: 4 }[accessor.type as string];
    if (accessor.componentType !== FLOAT || !width) throw new Error(`${path}: an animation track is not plain floats`);
    const data = Buffer.from(from.bin.subarray(start, start + (accessor.count as number) * width * 4));
    if (scale !== 1) {
      for (let at = 0; at < data.length; at += 4) data.writeFloatLE(data.readFloatLE(at) * scale, at);
      for (const bound of ['min', 'max'] as const) {
        if (Array.isArray(accessor[bound])) accessor[bound] = (accessor[bound] as number[]).map((value) => value * scale);
      }
    }
    delete accessor.byteOffset;
    const padded = Buffer.alloc(Math.ceil(data.length / 4) * 4);
    data.copy(padded);
    chunks.push(padded);
    base.gltf.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length });
    offset += padded.length;
    accessor.bufferView = base.gltf.bufferViews.length - 1;
    base.gltf.accessors.push(accessor);
    accessorMap.set(key, base.gltf.accessors.length - 1);
    return base.gltf.accessors.length - 1;
  };
  const merged: Animation = { name, samplers: [], channels: [] };
  for (const channel of clip.channels) {
    const bone = from.gltf.nodes[channel.target.node]?.name;
    const node = nodeByName.get(bone);
    if (node === undefined) throw new Error(`${path} animates "${bone}", which ${basePath} does not have`);
    const travel = channel.target.path === 'translation' && bone === ROOT_BONE;
    // Another character's bone lengths and sizes are not this one's: only turning carries over.
    if (retarget && channel.target.path !== 'rotation' && !travel) continue;
    const sampler = clip.samplers[channel.sampler]!;
    merged.samplers.push({ ...sampler, input: carry(sampler.input), output: carry(sampler.output, travel ? legRatio : 1) });
    merged.channels.push({ sampler: merged.samplers.length - 1, target: { node, path: channel.target.path } });
  }
  (base.gltf.animations ??= []).push(merged);
}
base.gltf.buffers[0]!.byteLength = offset;

let json = Buffer.from(JSON.stringify(base.gltf), 'utf8');
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const head = (length: number, type: string): Buffer => {
  const out = Buffer.alloc(8);
  out.writeUInt32LE(length, 0);
  out.write(type, 4, 'ascii');
  return out;
};
const header = Buffer.alloc(12);
header.write('glTF', 0, 'ascii');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + json.length + 8 + offset, 8);
writeFileSync(outPath, Buffer.concat([header, head(json.length, 'JSON'), json, head(offset, 'BIN\0'), ...chunks]));
console.log(`${outPath}: ${12 + 16 + json.length + offset} bytes, clips ${base.gltf.animations?.map((a) => a.name).join(', ')}`);
