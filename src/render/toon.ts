import { Color, DataTexture, MeshToonMaterial, NearestFilter, RedFormat, type ColorRepresentation } from 'three';

/**
 * Brine Key's toon look: light falls on a surface in three flat bands (shadow, mid, lit) instead
 * of a smooth gradient. Every lit surface in the game shares this one ramp, so the island, the
 * cars and the people all read as the same hand-painted world.
 */
const BANDS = new Uint8Array([90, 170, 255]);

let ramp: DataTexture | null = null;

/** The shared three-band light ramp (made on first use, so tests that never draw don't build it). */
export function toonRamp(): DataTexture {
  if (!ramp) {
    ramp = new DataTexture(BANDS, BANDS.length, 1, RedFormat);
    // Nearest filtering keeps the band edges hard: that is the whole toon effect.
    ramp.minFilter = NearestFilter;
    ramp.magFilter = NearestFilter;
    ramp.generateMipmaps = false;
    ramp.needsUpdate = true;
  }
  return ramp;
}

export interface ToonOptions {
  /** Glows in its own colour (neon, lit windows, lamps); scaled by `emissiveIntensity`. */
  readonly glow?: boolean;
  readonly emissiveIntensity?: number;
  readonly transparent?: boolean;
  readonly opacity?: number;
}

const shared = new Map<string, MeshToonMaterial>();

/**
 * A toon material in `colour`. Plain materials are shared per colour so a thousand façades cost a
 * handful of materials; ask for `unique` when the material will be recoloured (a car's paint).
 */
export function toon(colour: ColorRepresentation, options: ToonOptions = {}, unique = false): MeshToonMaterial {
  const key = `${new Color(colour).getHexString()}|${options.glow ? options.emissiveIntensity ?? 1 : 0}|${options.opacity ?? 1}|${options.transparent ?? false}`;
  const cached = unique ? undefined : shared.get(key);
  if (cached) return cached;
  const material = new MeshToonMaterial({
    color: colour,
    gradientMap: toonRamp(),
    ...(options.glow ? { emissive: colour, emissiveIntensity: options.emissiveIntensity ?? 1 } : {}),
    ...(options.transparent || (options.opacity ?? 1) < 1 ? { transparent: true, opacity: options.opacity ?? 1, depthWrite: false } : {}),
  });
  if (!unique) shared.set(key, material);
  return material;
}

let painted: MeshToonMaterial | null = null;

/** The one material for every model built with `kit.ts`: colour comes from each vertex. */
export function toonPainted(): MeshToonMaterial {
  painted ??= new MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: toonRamp() });
  return painted;
}
