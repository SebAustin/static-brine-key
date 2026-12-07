import {
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Object3D,
} from 'three';
import type { HeroKind, HeroSite } from './district-kit';
import { merge, part } from './kit';
import { toonPainted } from './toon';

/**
 * One landmark per District, seen from far off so a player knows where they are: the Marina
 * lighthouse, the Brine Key Motel sign, the KBRN 66.6 radio mast (The Undertow's own station) and
 * the Backroads wind pump. Each animates a little and glows with the Night.
 */
export interface HeroProp {
  readonly root: Object3D;
  /** `time` seconds into the Night; `glow` 0 (day) to 1 (night). */
  update(time: number, glow: number): void;
}

const box = new BoxGeometry(1, 1, 1);
const cylinder = new CylinderGeometry(0.5, 0.5, 1, 12);
const taper = new CylinderGeometry(0.38, 0.5, 1, 12);
const cone = new ConeGeometry(0.5, 1, 12);
const rock = new IcosahedronGeometry(1, 0);
const LANTERN = new Color('#ffe8a3');

/** A glowing material whose brightness follows the Night. */
function lamp(colour: string): MeshBasicMaterial {
  return new MeshBasicMaterial({ color: colour });
}

function lighthouse(): HeroProp {
  const root = new Group();
  root.add(
    new Mesh(
      merge([
        part(rock, '#5c5f6b', { at: [0, 0.5, 0], scale: [7, 3, 6] }),
        part(rock, '#6d7b8d', { at: [3, 0.2, 3], scale: [3, 2, 3] }),
        // A tapering tower in red and white bands.
        ...[0, 1, 2, 3, 4].map((i) =>
          part(taper, i % 2 ? '#e63946' : '#f1faee', { at: [0, 3 + i * 3 + 1.5, 0], scale: [5.2 - i * 0.4, 3, 5.2 - i * 0.4] }),
        ),
        part(cylinder, '#1d3557', { at: [0, 18.4, 0], scale: [4.4, 0.4, 4.4] }),
        part(cone, '#e63946', { at: [0, 22.2, 0], scale: [3.6, 2, 3.6] }),
      ]),
      toonPainted(),
    ),
  );
  const lanternMaterial = lamp('#ffe8a3');
  const lantern = new Mesh(cylinder, lanternMaterial);
  lantern.scale.set(2.6, 2.4, 2.6);
  lantern.position.y = 19.9;
  // The sweeping beam: a long, faint cone turning slowly.
  const beamMaterial = new MeshBasicMaterial({ color: '#fff2c4', transparent: true, opacity: 0.18, depthWrite: false, side: DoubleSide });
  const beam = new Mesh(new ConeGeometry(6, 90, 16, 1, true), beamMaterial);
  beam.rotation.z = Math.PI / 2;
  beam.position.x = 45;
  const beamPivot = new Group();
  beamPivot.position.y = 19.9;
  beamPivot.add(beam);
  root.add(lantern, beamPivot);
  return {
    root,
    update(time, glow) {
      beamPivot.rotation.y = time * 0.6;
      beam.visible = glow > 0.3;
      beamMaterial.opacity = 0.18 * glow;
      lanternMaterial.color.setScalar(0.55 + 0.45 * glow).multiply(LANTERN);
    },
  };
}


/** Neon lettering drawn into a texture (only in a browser: the sign needs a canvas). */
function signTexture(lines: readonly { text: string; colour: string; size: number }[], width: number, height: number): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#14101c';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const total = lines.reduce((sum, line) => sum + line.size * 1.25, 0);
  let y = (height - total) / 2;
  lines.forEach((line) => {
    ctx.font = `900 ${line.size}px Georgia, 'Times New Roman', serif`;
    ctx.shadowColor = line.colour;
    ctx.shadowBlur = line.size * 0.35;
    ctx.fillStyle = line.colour;
    ctx.fillText(line.text, width / 2, y + (line.size * 1.25) / 2);
    y += line.size * 1.25;
  });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function signPanel(texture: CanvasTexture | null, colour: string, width: number, height: number): { mesh: Mesh; material: MeshBasicMaterial } {
  const material = new MeshBasicMaterial({ color: '#ffffff', side: DoubleSide, ...(texture ? { map: texture } : { color: colour }) });
  const mesh = new Mesh(new PlaneGeometry(width, height), material);
  return { mesh, material };
}

function motelSign(): HeroProp {
  const root = new Group();
  root.add(
    new Mesh(
      merge([
        part(cylinder, '#2b2d42', { at: [0, 6, 0], scale: [0.8, 12, 0.8] }),
        part(box, '#2b2d42', { at: [0, 12.2, 0], scale: [13, 0.4, 0.8] }),
        part(box, '#ff3f8e', { at: [0, 19.5, -0.25], scale: [13.4, 14.6, 0.3] }),
      ]),
      toonPainted(),
    ),
  );
  const face = signPanel(
    signTexture([{ text: 'BRINE KEY', colour: '#2ef2ff', size: 70 }, { text: 'MOTEL', colour: '#ff3f8e', size: 150 }], 512, 384),
    '#ff3f8e',
    12.6,
    9.4,
  );
  face.mesh.position.set(0, 21.4, 0);
  const vacancy = signPanel(signTexture([{ text: 'VACANCY', colour: '#39ff88', size: 90 }], 512, 128), '#39ff88', 12.6, 3.2);
  vacancy.mesh.position.set(0, 14.6, 0);
  root.add(face.mesh, vacancy.mesh);
  return {
    root,
    update(time, glow) {
      face.material.color.setScalar(0.45 + 0.55 * glow);
      // VACANCY flickers at night, like it has for forty years.
      const flicker = glow > 0.5 && Math.sin(time * 13) + Math.sin(time * 7.3) > 1.6 ? 0.25 : 1;
      vacancy.material.color.setScalar((0.4 + 0.6 * glow) * flicker);
    },
  };
}

function radioMast(): HeroProp {
  const root = new Group();
  const segments = 7;
  root.add(
    new Mesh(
      merge([
        ...Array.from({ length: segments }, (_, i) =>
          part(taper, i % 2 ? '#f1faee' : '#e63946', { at: [0, i * 4 + 2, 0], scale: [1.6 - i * 0.16, 4, 1.6 - i * 0.16] }),
        ),
        // Guy-wire anchors and a dish.
        part(box, '#4a4e57', { at: [0, 0.3, 0], scale: [5, 0.6, 5] }),
        part(cylinder, '#c9d1d9', { at: [0.9, 14, 0], rotate: [0, 0, Math.PI / 2], scale: [2.2, 0.3, 2.2] }),
      ]),
      toonPainted(),
    ),
  );
  const board = signPanel(signTexture([{ text: 'KBRN 66.6', colour: '#ffe74c', size: 110 }], 512, 160), '#ffe74c', 8, 2.5);
  board.mesh.position.set(0, 5, 2.6);
  const beacon = lamp('#ff2a3a');
  const top = new Mesh(new IcosahedronGeometry(0.6, 1), beacon);
  top.position.y = segments * 4 + 0.4;
  root.add(board.mesh, top);
  return {
    root,
    update(time, glow) {
      board.material.color.setScalar(0.5 + 0.5 * glow);
      // An aircraft warning light: a slow blink.
      beacon.color.set(Math.floor(time * 1.2) % 2 === 0 ? '#ff2a3a' : '#40080c');
    },
  };
}

function windPump(): HeroProp {
  const root = new Group();
  const height = 12;
  root.add(
    new Mesh(
      merge([
        // Four splayed legs and a platform.
        ...[
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].map(([sx, sz]) =>
          part(box, '#6c584c', { at: [sx! * 1.2, height / 2, sz! * 1.2], rotate: [-sz! * 0.12, 0, sx! * 0.12], scale: [0.3, height, 0.3] }),
        ),
        part(box, '#6c584c', { at: [0, height, 0], scale: [1.6, 0.3, 1.6] }),
        // The tail vane.
        part(box, '#c9d1d9', { at: [0, height + 0.8, -2.4], scale: [0.1, 1.6, 2.4] }),
      ]),
      toonPainted(),
    ),
  );
  const fan = new Group();
  const blades = merge(
    Array.from({ length: 10 }, (_, i) =>
      part(box, i % 2 ? '#f1faee' : '#e63946', { at: [0, 1.4, 0], scale: [0.5, 2.6, 0.06] }).rotateZ((i / 10) * Math.PI * 2),
    ),
  );
  fan.add(new Mesh(blades, toonPainted()));
  fan.position.set(0, height + 0.8, 0.8);
  root.add(fan);
  return {
    root,
    update(time) {
      fan.rotation.z = time * 1.8;
    },
  };
}

const BUILDERS: Readonly<Record<HeroKind, () => HeroProp>> = {
  lighthouse,
  'motel-sign': motelSign,
  'radio-mast': radioMast,
  'wind-pump': windPump,
};

/** The hero prop for `site`, placed. */
export function createHeroProp(site: HeroSite): HeroProp {
  const prop = BUILDERS[site.kind]();
  prop.root.position.set(site.x, site.y, site.z);
  return prop;
}
