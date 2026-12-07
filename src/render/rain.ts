import { BufferAttribute, BufferGeometry, Color, LineSegments, ShaderMaterial, Vector3 } from 'three';

/**
 * Rain: a few thousand short streaks in a box that travels with the camera. Each streak's place is
 * fixed in the geometry; the shader makes it fall, wraps it back to the top, and keeps the box
 * round the camera, so the processor does nothing per drop and the whole squall is one draw call.
 */
export interface Rain {
  readonly mesh: LineSegments;
  /** `amount` 0 (none, hidden) to 1 (the squall at its height); `light` is the colour the drops catch. */
  update(time: number, eye: Vector3, amount: number, light: Color): void;
  dispose(): void;
}

const STREAKS = 2600;
/** The box of rain round the camera: metres across, and metres tall. */
const SPAN = 44;
const HEIGHT = 26;
const FALL_SPEED = 21;
const STREAK_LENGTH = 0.85;
/** The wind leans the rain: metres sideways per metre fallen. */
const LEAN = 0.22;

const VERTEX = `
attribute float aTip;
uniform float uTime;
uniform vec3 uEye;
uniform float uAmount;
varying float vAlpha;
void main() {
  vec3 p = position;
  float fallen = uTime * ${FALL_SPEED.toFixed(1)} * ( 0.8 + 0.4 * fract( p.x * 7.13 + p.z * 3.71 ) );
  p.y = mod( p.y - fallen, ${HEIGHT.toFixed(1)} );
  // Keep the box centred on the camera: each drop wraps round as she moves.
  p.xz = mod( p.xz - uEye.xz + ${(SPAN / 2).toFixed(1)}, ${SPAN.toFixed(1)} ) - ${(SPAN / 2).toFixed(1)} + uEye.xz;
  p.x += ( p.y + aTip * ${STREAK_LENGTH.toFixed(2)} ) * ${LEAN.toFixed(2)};
  p.y += uEye.y - ${(HEIGHT * 0.35).toFixed(1)} + aTip * ${STREAK_LENGTH.toFixed(2)};
  vec4 view = modelViewMatrix * vec4( p, 1.0 );
  // Only as many drops as the squall is strong; the far ones fade into the murk.
  float chosen = step( fract( position.x * 3.17 + position.z * 5.31 ), uAmount );
  vAlpha = chosen * ( 1.0 - smoothstep( 8.0, ${(SPAN / 2).toFixed(1)}, -view.z ) ) * ( 1.0 - aTip * 0.7 );
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = `
uniform vec3 uLight;
varying float vAlpha;
void main() {
  if ( vAlpha < 0.01 ) discard;
  gl_FragColor = vec4( uLight, vAlpha * 0.5 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createRain(): Rain {
  const positions = new Float32Array(STREAKS * 6);
  const tips = new Float32Array(STREAKS * 2);
  // A fixed scatter (not random): the same rain every time, and no need for a seed.
  for (let i = 0; i < STREAKS; i++) {
    const x = ((i * 0.6180339887) % 1) * SPAN;
    const y = ((i * 0.7548776662) % 1) * HEIGHT;
    const z = ((i * 0.5698402910) % 1) * SPAN;
    positions.set([x, y, z, x, y, z], i * 6);
    tips.set([0, 1], i * 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aTip', new BufferAttribute(tips, 1));
  const uniforms = { uTime: { value: 0 }, uEye: { value: new Vector3() }, uAmount: { value: 0 }, uLight: { value: new Color() } };
  const material = new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, fog: false });
  const mesh = new LineSegments(geometry, material);
  // The shader moves every drop, so the geometry's own bounds mean nothing.
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.visible = false;
  return {
    mesh,
    update(time, eye, amount, light) {
      mesh.visible = amount > 0.01;
      if (!mesh.visible) return;
      uniforms.uTime.value = time;
      uniforms.uEye.value.copy(eye);
      uniforms.uAmount.value = amount;
      uniforms.uLight.value.copy(light);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
