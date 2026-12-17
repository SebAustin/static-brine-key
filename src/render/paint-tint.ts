import { MeshStandardMaterial, type Color, type Texture } from 'three';

/**
 * Paint for a textured car body. The texture is drawn as it is, except where it shows a body
 * panel: those texels are white in the file (the car was generated in plain white paint), and are
 * recoloured with the car's paint, keeping the texture's own shading. Trim, glass, rubber and
 * lamps are dark or strongly coloured, so they keep their texture colour.
 */

/**
 * How the paint is told from everything else: bright enough, and close to grey. In linear light.
 * In the glasshouse (the `glazing` attribute is 1) light grey is glass, so only brighter white
 * counts as paint there: the pillars.
 */
export const PANEL = { brightFrom: 0.22, brightFull: 0.45, greyUnder: 0.1, greyOver: 0.22 } as const;
export const GLASSHOUSE_PANEL = { brightFrom: 0.6, brightFull: 0.72 } as const;
/** A police car's white, in linear light: the faceted cruiser's #f1f1ee. */
const LIVERY = [0.88, 0.88, 0.855] as const;

/** How much of a texel is body panel: 1 for bright near-white, 0 for dark or coloured. Mirrors the shader. */
export function panelShare(r: number, g: number, b: number, glazing = 0): number {
  const high = Math.max(r, g, b);
  const low = Math.min(r, g, b);
  const saturation = (high - low) / Math.max(high, 1e-3);
  const smooth = (from: number, to: number, value: number): number => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  const from = PANEL.brightFrom + (GLASSHOUSE_PANEL.brightFrom - PANEL.brightFrom) * glazing;
  const full = PANEL.brightFull + (GLASSHOUSE_PANEL.brightFull - PANEL.brightFull) * glazing;
  return smooth(from, full, high) * (1 - smooth(PANEL.greyUnder, PANEL.greyOver, saturation));
}

/** A number as GLSL reads a float: always with a decimal point. */
const glslFloat = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

const TINT_GLSL = /* glsl */ `
{
  vec3 texel = diffuseColor.rgb;
  float high = max( texel.r, max( texel.g, texel.b ) );
  float low = min( texel.r, min( texel.g, texel.b ) );
  float saturation = ( high - low ) / max( high, 1e-3 );
  float from = mix( ${glslFloat(PANEL.brightFrom)}, ${glslFloat(GLASSHOUSE_PANEL.brightFrom)}, vGlazing );
  float full = mix( ${glslFloat(PANEL.brightFull)}, ${glslFloat(GLASSHOUSE_PANEL.brightFull)}, vGlazing );
  float panel = smoothstep( from, full, high ) * ( 1.0 - smoothstep( ${glslFloat(PANEL.greyUnder)}, ${glslFloat(PANEL.greyOver)}, saturation ) );
  // A police car's doors and roof are white whatever its paint.
  vec3 colour = mix( uPaint, LIVERY, vLivery );
  // The white paint's own light and shade, carried over to the car's colour.
  diffuseColor.rgb = mix( texel, colour * min( high / 0.85, 1.2 ), panel );
}`;

/**
 * A material for one car: `map` with its white panels in `paint`. `paint` is read every frame, so
 * a respray or damage that changes it in place shows at once. Every car shares one compiled program.
 */
export function tintedPaint(map: Texture, paint: Color, finish: { readonly roughness: number; readonly metalness: number }): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ map, roughness: finish.roughness, metalness: finish.metalness });
  const uPaint = { value: paint };
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uPaint'] = uPaint;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glazing;\nattribute float livery;\nvarying float vGlazing;\nvarying float vLivery;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlazing = glazing;\nvLivery = livery;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uPaint;\nvarying float vGlazing;\nvarying float vLivery;\nconst vec3 LIVERY = vec3( ${LIVERY.map(glslFloat).join(', ')} );`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${TINT_GLSL}`);
  };
  material.customProgramCacheKey = () => 'tinted-paint';
  return material;
}
