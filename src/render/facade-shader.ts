import { Color, MeshStandardMaterial } from 'three';
import { NOISE_GLSL, WEAR_SWITCH } from './grain';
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

/** What a District's buildings have at street level. */
export type GroundFloor =
  /** Shopfronts: wide glass bays under a coloured signboard, with a door in some. */
  | 'shops'
  /** Warehouse fronts: slatted roller doors. */
  | 'loading'
  /** Barn fronts: tall plank doors in white frames. */
  | 'barn';

export interface StreetLevel {
  readonly kind: GroundFloor;
  /** Height of the ground floor, and the width of one bay along the wall, in metres. */
  readonly height: number;
  readonly bay: number;
}

const GROUND_MODE: Readonly<Record<GroundFloor, number>> = { shops: 1, loading: 2, barn: 3 };

export interface FacadeMaterial {
  readonly material: MeshStandardMaterial;
  /** 0 by day to 1 at night. */
  setGlow(glow: number): void;
}

/** Share of windows that are lit at night. */
const LIT_SHARE = 0.36;
/** How brightly a lit window glows at full Night: a room light behind glass, not a floodlight. */
const WINDOW_GLOW = 0.8;

export function createFacadeMaterial(grid: WindowGrid, glowColour: string, street?: StreetLevel): FacadeMaterial {
  const material = new MeshStandardMaterial({ color: '#ffffff', roughness: MATT, metalness: 0 });
  const uniforms = {
    uWindowGrid: { value: [grid.across, grid.up, grid.width, grid.height] },
    uWindowGlow: { value: new Color(glowColour) },
    uGlow: { value: 0 },
    uLitShare: { value: LIT_SHARE },
    uWear: WEAR_SWITCH,
    // Ground floor: height, bay width, kind (0: none).
    uStreet: { value: street ? [street.height, street.bay, GROUND_MODE[street.kind]] : [0, 1, 0] },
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
uniform vec3 uStreet;
uniform float uWear;
varying vec3 vFacadeWorld;
varying vec3 vFacadeNormal;
varying float vFacadeTop;
float facadeHash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
${NOISE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float facadeLit = 0.0;
float facadeWindow = 0.0;
vec3 facadeSign = vec3( 0.0 );
if ( abs( vFacadeNormal.y ) < 0.5 ) {
  // Along the wall (perpendicular to its normal) and up it.
  vec2 along = vec2( -vFacadeNormal.z, vFacadeNormal.x );
  float run = dot( vFacadeWorld.xz, along );
  float height = vFacadeWorld.y;
  // A low building's street level stops short of its roof.
  float ground = uStreet.z > 0.5 ? min( uStreet.x, max( vFacadeTop - 1.1, 1.9 ) ) : 1.4;
  vec2 block = floor( vFacadeWorld.xz / 37.0 );
  // Weathering: uneven paint, rain streaks down from the roof, splash and dirt along the foot, and a fine grain.
  if ( uWear > 0.5 ) {
    vec2 onWall = vec2( run, height );
    float streak = grainNoise( vec2( run * 1.7, height * 0.09 ) ) * smoothstep( vFacadeTop - 7.0, vFacadeTop, height );
    diffuseColor.rgb *= 0.9 + 0.2 * grainFbm( onWall * 0.13 );
    diffuseColor.rgb *= 1.0 - 0.2 * streak;
    diffuseColor.rgb *= 1.0 - 0.22 * ( 1.0 - smoothstep( 0.0, 1.6, height ) ) * ( 0.5 + 0.5 * grainNoise( vec2( run * 0.9, 3.0 ) ) );
    diffuseColor.rgb *= 0.96 + 0.08 * grainNoise( onWall * 8.0 );
  }
  // Upper floors: a grid of windows, each in a paler frame, with a line at every floor.
  vec2 cellPos = vec2( run / uWindowGrid.x, ( height - ground ) / uWindowGrid.y );
  vec2 cell = floor( cellPos );
  vec2 inCell = fract( cellPos );
  vec2 fromCentre = abs( inCell - vec2( 0.5, 0.55 ) );
  float upper = step( ground, height ) * step( height, vFacadeTop - 0.9 );
  float window = step( fromCentre.x, uWindowGrid.z * 0.5 ) * step( fromCentre.y, uWindowGrid.w * 0.5 ) * upper;
  vec2 frame = vec2( 0.09 / uWindowGrid.x, 0.09 / uWindowGrid.y );
  float framed = step( fromCentre.x, uWindowGrid.z * 0.5 + frame.x ) * step( fromCentre.y, uWindowGrid.w * 0.5 + frame.y ) * upper;
  diffuseColor.rgb *= 1.0 + 0.28 * ( framed - window );
  float course = step( inCell.y * uWindowGrid.y, 0.14 ) * step( ground, height );
  diffuseColor.rgb *= 1.0 - 0.2 * course;
  // The top of the wall, under the roof line, is a shade darker.
  diffuseColor.rgb *= 1.0 - 0.12 * step( vFacadeTop - 0.5, height );
  // Some rooms are bright, some dim behind a curtain.
  float lit = step( 1.0 - uLitShare, facadeHash( cell + block ) ) * ( 0.45 + 0.55 * facadeHash( cell * 1.7 + block + 5.0 ) );
  // Street level: bays along the wall, by the District's kind.
  if ( uStreet.z > 0.5 && height < ground ) {
    float bayPos = run / uStreet.y;
    float bay = floor( bayPos );
    float across = abs( fract( bayPos ) - 0.5 );
    float roll = facadeHash( vec2( bay, 7.0 ) + block );
    vec3 wall = diffuseColor.rgb;
    // A plinth along the foot of the wall.
    diffuseColor.rgb = wall * ( height < 0.35 ? 0.55 : 0.92 );
    if ( uStreet.z < 1.5 ) {
      // Shops: glass under a signboard in the shop's own colour; some bays are a door.
      float isDoor = step( roll, 0.28 );
      float glassWide = mix( 0.4, 0.17, isDoor );
      float glassFoot = mix( 0.7, 0.12, isDoor );
      float pane = step( across, glassWide ) * step( glassFoot, height ) * step( height, ground - 1.0 );
      float mullion = step( abs( across - glassWide * 0.5 ), 0.012 ) * ( 1.0 - isDoor );
      float board = step( across, 0.46 ) * step( ground - 0.82, height ) * step( height, ground - 0.2 );
      vec3 paint = 0.5 + 0.5 * cos( 6.2831 * ( facadeHash( vec2( bay, 3.0 ) + block ) + vec3( 0.0, 0.33, 0.67 ) ) );
      paint = mix( vec3( dot( paint, vec3( 0.333 ) ) ), paint, 0.42 ) * 0.7;
      diffuseColor.rgb = mix( diffuseColor.rgb, paint, board );
      window = pane * ( 1.0 - mullion );
      // Most shops keep a light on; their signs glow a little too.
      lit = step( 0.5, facadeHash( vec2( bay, 11.0 ) + block ) ) * ( 0.6 + 0.4 * facadeHash( vec2( bay, 13.0 ) + block ) );
      facadeSign = paint * board * lit * 0.22;
    } else if ( uStreet.z < 2.5 ) {
      // Warehouses: a slatted roller door in about half the bays.
      float door = step( roll, 0.55 ) * step( across, 0.38 ) * step( height, ground - 0.7 );
      float slat = 0.82 + 0.18 * step( 0.5, fract( height * 3.0 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.62, 0.64, 0.66 ) * slat, door );
      window = 0.0;
    } else {
      // Barns: a tall plank door in a white frame in some bays.
      float has = step( roll, 0.45 );
      float door = has * step( across, 0.3 ) * step( height, ground - 0.6 );
      float trim = has * step( across, 0.34 ) * step( height, ground - 0.5 ) - door;
      float plank = 0.8 + 0.2 * step( 0.5, fract( run * 2.2 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.93, 0.9, 0.84 ), trim );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.2, 0.13, 0.1 ) * plank, door );
      window = 0.0;
    }
  }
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
totalEmissiveRadiance += ( uWindowGlow * facadeLit + facadeSign ) * uGlow;`,
      );
  };
  // The grid is only uniforms: every District's façades share one compiled program.
  material.customProgramCacheKey = () => 'facade';
  return {
    material,
    setGlow(glow) {
      uniforms.uGlow.value = Math.min(1, Math.max(0, glow)) * WINDOW_GLOW;
    },
  };
}
