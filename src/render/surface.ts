import { Color, MeshStandardMaterial, type ColorRepresentation } from 'three';

/**
 * Brine Key's surfaces (ADR-0007): every lit thing in the game is a physically based material, so
 * the island, the cars and the people all answer to the same sun, moon, lamps and sky. A surface
 * is described by how rough it is (matt plaster to wet glass) and how metallic.
 */
export interface SurfaceOptions {
  /** Glows in its own colour (lit pads, sirens); scaled by `emissiveIntensity`. */
  readonly glow?: boolean;
  readonly emissiveIntensity?: number;
  readonly transparent?: boolean;
  readonly opacity?: number;
  /** 0 mirror-smooth to 1 matt. Plaster, asphalt and cloth sit near 0.9. */
  readonly roughness?: number;
  /** 0 for paint, stone and skin; towards 1 for bare metal. */
  readonly metalness?: number;
}

/** Matt, like weathered plaster: the default for anything not told otherwise. */
export const MATT = 0.9;

const shared = new Map<string, MeshStandardMaterial>();

/**
 * A surface in `colour`. Plain materials are shared per colour and finish so a thousand façades
 * cost a handful of materials; ask for `unique` when the material will be recoloured (a car's paint).
 */
export function surface(colour: ColorRepresentation, options: SurfaceOptions = {}, unique = false): MeshStandardMaterial {
  const roughness = options.roughness ?? MATT;
  const metalness = options.metalness ?? 0;
  const key = [new Color(colour).getHexString(), options.glow ? options.emissiveIntensity ?? 1 : 0, options.opacity ?? 1, options.transparent ?? false, roughness, metalness].join('|');
  const cached = unique ? undefined : shared.get(key);
  if (cached) return cached;
  const material = new MeshStandardMaterial({
    color: colour,
    roughness,
    metalness,
    ...(options.glow ? { emissive: colour, emissiveIntensity: options.emissiveIntensity ?? 1 } : {}),
    ...(options.transparent || (options.opacity ?? 1) < 1 ? { transparent: true, opacity: options.opacity ?? 1, depthWrite: false } : {}),
  });
  if (!unique) shared.set(key, material);
  return material;
}

let paintedMaterial: MeshStandardMaterial | null = null;

/** The one material for every model built with `kit.ts`: colour comes from each vertex. */
export function painted(): MeshStandardMaterial {
  paintedMaterial ??= new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.8, metalness: 0 });
  return paintedMaterial;
}
