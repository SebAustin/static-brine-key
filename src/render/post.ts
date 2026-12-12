import { HalfFloatType, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/**
 * What is done to a finished frame, so the island reads as filmed rather than drawn:
 * - `bloom`: lamps, neon and lit windows bleed a little light into the air round them, and the
 *   picture is graded like film (a touch less colour, darker corners, a fine grain).
 * - `full`: as `bloom`, and corners and the ground under things darken where less sky reaches
 *   (ambient occlusion). It draws the scene a second time, so it is for a good GPU.
 */
export type PostLevel = 'none' | 'bloom' | 'full';

export interface Post {
  /** Draw this frame, `time` seconds into the Night. */
  render(time: number): void;
  resize(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
}

/** Below this many frames a second, measured over WATCH_SECONDS of play, the finishing passes are not worth their cost. */
export const TOO_SLOW_FPS = 24;
const WATCH_SECONDS = 2.5;
/** A gap this long is a pause or a hidden tab, not a slow frame. */
const STALL_SECONDS = 5;
/** The first frames compile shaders and upload geometry: they say nothing about the frames after. */
const WARM_UP_FRAMES = 3;

/**
 * Watches the frame rate while the finishing passes are on, to shed them (and surface wear) on a
 * machine that cannot afford them. A machine that cannot keep up (one
 * drawing in software, whatever it calls its renderer) is found by what it does: `slow` turns true
 * once a stretch of play averages under TOO_SLOW_FPS, and stays true.
 */
export function createFrameWatch(): { frame(seconds: number): void; readonly slow: boolean } {
  let time = 0;
  let frames = 0;
  let slow = false;
  let seen = 0;
  return {
    frame(seconds) {
      seen += 1;
      if (slow || seen <= WARM_UP_FRAMES || !(seconds > 0) || seconds > STALL_SECONDS) return;
      time += seconds;
      frames += 1;
      if (time < WATCH_SECONDS) return;
      slow = frames / time < TOO_SLOW_FPS;
      time = 0;
      frames = 0;
    },
    get slow() {
      return slow;
    },
  };
}

/** Only what is brighter than this (a lamp, a sign, a lit window) blooms. */
const BLOOM = { strength: 0.16, radius: 0.4, threshold: 0.92 } as const;
/** How far, in metres, a surface looks for something shading it. */
const OCCLUSION = { radius: 0.9, intensity: 1 } as const;

const Grade = {
  name: 'Grade',
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uSaturation: { value: 0.9 }, uVignette: { value: 0.3 }, uGrain: { value: 0.035 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uSaturation;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D( tDiffuse, vUv );
      vec3 colour = texel.rgb;
      float luma = dot( colour, vec3( 0.2126, 0.7152, 0.0722 ) );
      colour = mix( vec3( luma ), colour, uSaturation );
      // Darker towards the corners, as a lens is.
      vec2 fromCentre = vUv - 0.5;
      colour *= 1.0 - uVignette * smoothstep( 0.25, 0.85, dot( fromCentre, fromCentre ) * 2.0 );
      // Grain that changes every frame, strongest in the mid-tones.
      float noise = fract( sin( dot( vUv * vec2( 1287.1, 911.7 ) + uTime * 7.31, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5;
      colour += noise * uGrain * ( 0.4 + luma );
      gl_FragColor = vec4( max( colour, 0.0 ), texel.a );
    }`,
};

export function createPost(renderer: WebGLRenderer, scene: Scene, camera: Camera, level: Exclude<PostLevel, 'none'>, antialias: boolean): Post {
  const size = renderer.getDrawingBufferSize(new Vector2());
  // Half-float, so a lamp can be brighter than white until the tone map rolls it off; multisampled for smooth edges.
  const target = new WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), { type: HalfFloatType, samples: antialias ? 2 : 0 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const occlusion = level === 'full' ? new GTAOPass(scene, camera, size.x, size.y) : null;
  if (occlusion) {
    occlusion.updateGtaoMaterial({ radius: OCCLUSION.radius, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 });
    occlusion.blendIntensity = OCCLUSION.intensity;
    // Shading that soft needs a quarter of the pixels: it is worked out at half size and laid over the full frame.
    const fullSize = occlusion.setSize.bind(occlusion);
    occlusion.setSize = (width, height) => fullSize(Math.ceil(width / 2), Math.ceil(height / 2));
    occlusion.setSize(size.x, size.y);
    composer.addPass(occlusion);
  }
  composer.addPass(new UnrealBloomPass(new Vector2(size.x, size.y), BLOOM.strength, BLOOM.radius, BLOOM.threshold));
  const grade = new ShaderPass(Grade);
  composer.addPass(grade);
  // Tone mapping and the screen's colour space, last.
  composer.addPass(new OutputPass());
  return {
    render(time) {
      grade.uniforms['uTime']!.value = time % 1000;
      composer.render();
    },
    resize(width, height, pixelRatio) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
    },
    dispose() {
      composer.passes.forEach((pass) => pass.dispose());
      composer.dispose();
      target.dispose();
    },
  };
}
