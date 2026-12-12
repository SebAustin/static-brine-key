import type { Quality } from '../app/settings';
import type { PostLevel } from './post';

/**
 * What each graphics quality costs. Low is for older laptops and software rendering: fewer pixels,
 * a short draw distance, no façade props, no shadows and no reflections. High is for a good GPU: full resolution on high-DPI
 * screens and a longer view.
 */
export interface QualityPreset {
  /** The most device pixels per CSS pixel to render (the screen's own ratio is the other cap). */
  readonly maxPixelRatio: number;
  /** Smooth edges. Set when the renderer is made, so a change applies from the next Night. */
  readonly antialias: boolean;
  /** Cars further than this from Rosa are not drawn, in metres. */
  readonly drawDistance: number;
  /** Fog distances are scaled by this, so the world fades out before the draw distance. */
  readonly fogScale: number;
  /** Awnings, signs, roof units, tanks, boats: the District kits' props. */
  readonly props: boolean;
  /** The camera's far plane, in metres. */
  readonly far: number;
  /** The sun and moon's shadow map, in pixels a side; 0 casts no shadows. */
  readonly shadows: number;
  /** Surfaces reflect the sky (cars, glass, water). */
  readonly reflections: boolean;
  /** Falling rain is drawn in a squall (wet roads and thick air show on every preset). */
  readonly rain: boolean;
  /** What is done to the finished frame: bloom and a film grade, and ambient occlusion on top. */
  readonly post: PostLevel;
  /** Surfaces show wear: speckle, cracks, stains and streaks, worked out per pixel. */
  readonly wear: boolean;
}

export const QUALITY_PRESETS: Readonly<Record<Quality, QualityPreset>> = {
  low: { maxPixelRatio: 0.75, antialias: false, drawDistance: 160, fogScale: 0.65, props: false, far: 520, shadows: 0, reflections: false, rain: false, post: 'none', wear: false },
  medium: { maxPixelRatio: 1.5, antialias: true, drawDistance: 260, fogScale: 1, props: true, far: 1200, shadows: 1024, reflections: true, rain: true, post: 'bloom', wear: true },
  high: { maxPixelRatio: 2, antialias: true, drawDistance: 360, fogScale: 1.2, props: true, far: 1400, shadows: 2048, reflections: true, rain: true, post: 'full', wear: true },
};

/** The pixel ratio to render at on a screen whose own ratio is `devicePixelRatio`. */
export function pixelRatioFor(quality: Quality, devicePixelRatio: number): number {
  const device = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(device, QUALITY_PRESETS[quality].maxPixelRatio);
}
