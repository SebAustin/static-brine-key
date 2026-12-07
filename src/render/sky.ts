import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLRenderer } from 'three';
import type { Grade } from './palette';

/**
 * The sky over Brine Key: a dome that fades from the hazy horizon to the colour overhead, with the
 * sun or moon as a soft disc and stars once the Night is dark. The same dome, rendered small, is
 * what smooth surfaces reflect (car paint, glass, water).
 */
export interface Sky {
  readonly dome: Mesh;
  /** Follow the Night, and keep the dome centred on the camera at `eye`. */
  update(grade: Grade, eye: Vector3, overcast?: number): void;
  /** What surfaces reflect right now; redrawn only when the sky has visibly moved on. */
  reflection(renderer: WebGLRenderer, nightProgress: number, overcast?: number): Texture;
  dispose(): void;
}

/** The dome sits inside every quality preset's far plane. */
const RADIUS = 400;
/** The reflection is redrawn after the Night has moved on this much (about fifty times a Night). */
const REFLECTION_STEP = 0.02;

const VERTEX = `
varying vec3 vSkyDir;
void main() {
  vSkyDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

const FRAGMENT = `
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uSun;
uniform vec3 uSunFrom;
uniform float uNight;
varying vec3 vSkyDir;
void main() {
  vec3 dir = normalize( vSkyDir );
  float up = max( dir.y, 0.0 );
  // Most of the change happens low down: haze hugs the horizon.
  vec3 colour = mix( uHorizon, uZenith, pow( up, 0.45 ) );
  float toSun = max( dot( dir, uSunFrom ), 0.0 );
  colour += uSun * ( pow( toSun, 6.0 ) * 0.12 + pow( toSun, 90.0 ) * 0.5 + smoothstep( 0.9993, 0.9996, toSun ) * 1.5 );
  // Stars: one per cell of a coarse grid on the dome, only overhead and only at night.
  vec3 cell = floor( dir * 420.0 );
  float star = step( 0.9988, fract( sin( dot( cell, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ) );
  colour += vec3( 0.75, 0.8, 0.9 ) * star * uNight * smoothstep( 0.12, 0.5, dir.y );
  gl_FragColor = vec4( colour, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(): Sky {
  const uniforms = {
    uHorizon: { value: new Color() },
    uZenith: { value: new Color() },
    uSun: { value: new Color() },
    uSunFrom: { value: new Vector3(0, 1, 0) },
    uNight: { value: 0 },
  };
  const material = new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: BackSide, depthTest: false, depthWrite: false, fog: false });
  const geometry = new SphereGeometry(RADIUS, 32, 16);
  const dome = new Mesh(geometry, material);
  dome.frustumCulled = false;
  dome.renderOrder = -1000;

  // A second scene holding only the dome: the reflection never includes the island itself.
  const reflected = new Scene();
  const mirror = new Mesh(geometry, material);
  mirror.frustumCulled = false;
  reflected.add(mirror);
  let generator: PMREMGenerator | null = null;
  let target: ReturnType<PMREMGenerator['fromScene']> | null = null;
  let drawnAt = Number.NaN;

  return {
    dome,
    update(grade, eye, overcast = 0) {
      uniforms.uHorizon.value.set(grade.sky);
      uniforms.uZenith.value.set(grade.zenith);
      // Cloud hides the disc and the stars; `overcast` runs from 0 (clear) to 1.
      uniforms.uSun.value.set(grade.sun).multiplyScalar(grade.sunIntensity * (1 - 0.8 * overcast));
      uniforms.uSunFrom.value.set(...grade.sunFrom);
      // Stars come out with the lamps, but later: only in the last of the dusk.
      uniforms.uNight.value = (Math.max(0, grade.glow - 0.6) / 0.4) * (1 - overcast);
      dome.position.copy(eye);
    },
    reflection(renderer, nightProgress, overcast = 0) {
      // The sky also changes as cloud comes and goes: count that as time passing.
      // Cloud moves in four coarse steps, so a squall arriving costs a few redraws, not one a second.
      const moment = nightProgress + Math.round(overcast * 4) * REFLECTION_STEP;
      if (target && Math.abs(moment - drawnAt) < REFLECTION_STEP) return target.texture;
      generator ??= new PMREMGenerator(renderer);
      const next = generator.fromScene(reflected, 0, 1, RADIUS * 2);
      target?.dispose();
      target = next;
      drawnAt = moment;
      return target.texture;
    },
    dispose() {
      target?.dispose();
      generator?.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
