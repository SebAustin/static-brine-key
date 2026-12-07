import { Color, MeshStandardMaterial } from 'three';
import { MATT } from './surface';

/**
 * Building walls with windows, drawn by the shader rather than modelled: a grid laid out from each
 * wall's world position, dark, glossy glass by day, and a scattering of lit windows that glow as the Night
 * deepens. It costs no geometry, so every building on the island gets windows for free.
 */
export interface WindowGrid {
  /** Metres between windows along a wall, and between floors. */
  readonly across: number;
  readonly up: number;
  /** A window's share of its cell, across and up (0..1). */
  readonly width: number;
  readonly height: number;
}

export interface FacadeMaterial {
  readonly material: MeshStandardMaterial;
  /** 0 by day to 1 at night. */
  setGlow(glow: number): void;
}

/** Share of windows that are lit at night. */
const LIT_SHARE = 0.5;

export function createFacadeMaterial(grid: WindowGrid, glowColour: string): FacadeMaterial {
  const material = new MeshStandardMaterial({ color: '#ffffff', roughness: MATT, metalness: 0 });
  const uniforms = {
    uWindowGrid: { value: [grid.across, grid.up, grid.width, grid.height] },
    uWindowGlow: { value: new Color(glowColour) },
    uGlow: { value: 0 },
    uLitShare: { value: LIT_SHARE },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vFacadeWorld;
varying vec3 vFacadeNormal;
varying float vFacadeTop;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
#ifdef USE_INSTANCING
  mat4 facadeModel = modelMatrix * instanceMatrix;
#else
  mat4 facadeModel = modelMatrix;
#endif
vFacadeWorld = ( facadeModel * vec4( transformed, 1.0 ) ).xyz;
vFacadeNormal = normalize( mat3( facadeModel ) * objectNormal );
vFacadeTop = ( facadeModel * vec4( 0.0, 0.5, 0.0, 1.0 ) ).y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec4 uWindowGrid;
uniform vec3 uWindowGlow;
uniform float uGlow;
uniform float uLitShare;
varying vec3 vFacadeWorld;
varying vec3 vFacadeNormal;
varying float vFacadeTop;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float facadeLit = 0.0;
float facadeWindow = 0.0;
if ( abs( vFacadeNormal.y ) < 0.5 ) {
  // Along the wall (perpendicular to its normal) and up it, in window cells.
  vec2 along = vec2( -vFacadeNormal.z, vFacadeNormal.x );
  vec2 cellPos = vec2( dot( vFacadeWorld.xz, along ) / uWindowGrid.x, vFacadeWorld.y / uWindowGrid.y );
  vec2 cell = floor( cellPos );
  vec2 inCell = fract( cellPos );
  float window = step( abs( inCell.x - 0.5 ), uWindowGrid.z * 0.5 ) * step( abs( inCell.y - 0.55 ), uWindowGrid.w * 0.5 );
  // Nothing at street level or right under the roof.
  window *= step( 1.4, vFacadeWorld.y ) * step( vFacadeWorld.y, vFacadeTop - 0.9 );
  float lit = step( 1.0 - uLitShare, fract( sin( dot( cell + floor( vFacadeWorld.xz / 37.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) );
  facadeLit = window * lit;
  facadeWindow = window;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.1, 0.13, 0.19 ), window );
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
// Glass is smooth where the wall is matt, so windows catch the lamps and the sky.
roughnessFactor = mix( roughnessFactor, 0.12, facadeWindow );`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += uWindowGlow * facadeLit * uGlow;`,
      );
  };
  // The grid is only uniforms: every District's façades share one compiled program.
  material.customProgramCacheKey = () => 'facade';
  return {
    material,
    setGlow(glow) {
      uniforms.uGlow.value = Math.min(1, Math.max(0, glow)) * 1.3;
    },
  };
}
