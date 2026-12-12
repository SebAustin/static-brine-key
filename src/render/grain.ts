import type { MeshStandardMaterial } from 'three';

/**
 * Wear on the island's big flat surfaces, drawn by the shader from each point's place in the world:
 * speckle and resurfaced patches on asphalt, joints and stains on concrete paving, mottled ground.
 * It costs no texture files and lines up across every mesh, so a road and the next road match.
 */
export type Ground = 'asphalt' | 'paving' | 'earth';

/** Value noise and a few octaves of it, shared with the façade shader. */
export const NOISE_GLSL = `
float grainHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float grainNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( grainHash( i ), grainHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( grainHash( i + vec2( 0.0, 1.0 ) ), grainHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float grainFbm( vec2 p ) {
  return grainNoise( p ) * 0.5 + grainNoise( p * 2.03 + 17.0 ) * 0.3 + grainNoise( p * 4.01 + 43.0 ) * 0.2;
}`;

/** One switch for every worn surface, façades included: the noise is worked out per pixel, which a machine without a GPU cannot afford. */
export const WEAR_SWITCH = { value: 1 };

/** Draw surfaces worn (true) or plain (false). */
export function setWear(on: boolean): void {
  WEAR_SWITCH.value = on ? 1 : 0;
}

const WEAR: Readonly<Record<Ground, string>> = {
  // Speckled aggregate, paler resurfaced patches, hairline cracks, and smoother where tyres polish it.
  asphalt: `
  float speck = grainNoise( vGrainWorld.xz * 7.0 );
  float resurfaced = grainFbm( vGrainWorld.xz * 0.045 );
  float crack = 1.0 - smoothstep( 0.0, 0.018, abs( grainNoise( vGrainWorld.xz * 0.33 + 9.0 ) - 0.5 ) );
  diffuseColor.rgb *= 0.86 + 0.16 * speck + 0.22 * ( resurfaced - 0.5 );
  diffuseColor.rgb *= 1.0 - 0.35 * crack;
  grainRough = -0.12 * resurfaced;`,
  // Slabs with dark joints, each a slightly different grey, with stains across them.
  paving: `
  vec2 slab = vGrainWorld.xz / 1.6;
  vec2 joint = abs( fract( slab ) - 0.5 );
  float seam = step( 0.47, max( joint.x, joint.y ) );
  diffuseColor.rgb *= 0.9 + 0.14 * grainHash( floor( slab ) ) + 0.2 * ( grainFbm( vGrainWorld.xz * 0.11 ) - 0.5 );
  diffuseColor.rgb *= 1.0 - 0.28 * seam;
  diffuseColor.rgb *= 0.95 + 0.08 * grainNoise( vGrainWorld.xz * 9.0 );`,
  // Scrub and sand: broad mottling with a fine grain over it.
  earth: `
  diffuseColor.rgb *= 0.82 + 0.34 * grainFbm( vGrainWorld.xz * 0.06 ) + 0.1 * ( grainNoise( vGrainWorld.xz * 3.1 ) - 0.5 );`,
};

/** Give `material` the wear of `ground`. Materials of one kind share a compiled program. */
export function weather(material: MeshStandardMaterial, ground: Ground): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uWear'] = WEAR_SWITCH;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrainWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGrainWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uWear;\nvarying vec3 vGrainWorld;\n${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat grainRough = 0.0;\nif ( uWear > 0.5 ) {${WEAR[ground]}\n}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor + grainRough, 0.05, 1.0 );');
  };
  material.customProgramCacheKey = () => `grain-${ground}`;
  return material;
}
