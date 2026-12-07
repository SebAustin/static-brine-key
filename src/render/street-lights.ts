import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Points, PointsMaterial, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import type { Road, WorldLayout } from '../sim';
import { surface } from './surface';

/**
 * Sodium street lamps along Brine Key's paved roads: a pole at the kerb, a lit head, and the pool
 * of orange light it throws on the road. The pools are drawn, not computed: hundreds of real lights
 * would cost far more than the frame can spare, and a pool on the asphalt is what the eye reads.
 * Dirt roads have no lamps, so the Backroads stay dark.
 */
export interface LampSite {
  readonly x: number;
  readonly z: number;
  /** Where the lamp's light lands: a point on the road beside it. */
  readonly poolX: number;
  readonly poolZ: number;
}

/** Metres between lamps along a road; they alternate sides. */
export const LAMP_SPACING = 32;
const KERB_OFFSET = 1.4;
/** On a bridge there is no kerb to stand on: lamps stand on the deck, this far in from its edge. */
const DECK_INSET = 0.7;
/** No lamp stands within this of another road's carriageway (a junction, a side street). */
const ROAD_CLEARANCE = 0.6;

/** Metres from (x, z) to the centre line of `road`. */
function distanceToRoad(road: Road, x: number, z: number): number {
  const dx = road.to.x - road.from.x;
  const dz = road.to.z - road.from.z;
  const lengthSquared = dx * dx + dz * dz || 1;
  const t = Math.min(1, Math.max(0, ((x - road.from.x) * dx + (z - road.from.z) * dz) / lengthSquared));
  return Math.hypot(x - (road.from.x + dx * t), z - (road.from.z + dz * t));
}
const POLE_HEIGHT = 7;
export const SODIUM = '#ffa94d';
const POOL_SIZE = 16;

/** Where the lamps stand: worked out from the roads alone, so the same island always gets the same lamps. */
export function lampSites(layout: WorldLayout): LampSite[] {
  return layout.roads.flatMap((road) => {
    if (road.surface === 'dirt') return [];
    const dx = road.to.x - road.from.x;
    const dz = road.to.z - road.from.z;
    const length = Math.hypot(dx, dz);
    if (length < LAMP_SPACING) return [];
    const along = { x: dx / length, z: dz / length };
    const across = { x: along.z, z: -along.x };
    const count = Math.floor(length / LAMP_SPACING);
    const others = layout.roads.filter((other) => other !== road);
    return Array.from({ length: count }, (_, i) => {
      const d = (i + 0.5) * (length / count);
      const side = i % 2 === 0 ? 1 : -1;
      const edge = road.surface === 'bridge' ? road.width / 2 - DECK_INSET : road.width / 2 + KERB_OFFSET;
      const cx = road.from.x + along.x * d;
      const cz = road.from.z + along.z * d;
      return { x: cx + across.x * edge * side, z: cz + across.z * edge * side, poolX: cx + across.x * road.width * 0.2 * side, poolZ: cz + across.z * road.width * 0.2 * side };
      // A lamp beside one road must not stand in the middle of another.
    }).filter((site) => !others.some((other) => distanceToRoad(other, site.x, site.z) < other.width / 2 + ROAD_CLEARANCE));
  });
}

/** A soft round spot, bright in the middle: the shape of light on the ground. */
export function poolTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

/** A material that adds light to whatever is under it, shaped by `poolTexture`. */
export function poolMaterial(texture: CanvasTexture): MeshBasicMaterial {
  return new MeshBasicMaterial({
    map: texture,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -8,
    polygonOffsetUnits: -32,
  });
}

export interface StreetLights {
  readonly root: Group;
  /** `glow` 0 by day to 1 at night; `haze` 0 clear to 1 thick (lamps wear halos); `wet` 0 dry to 1 (pools shine on wet road). */
  setGlow(glow: number, haze?: number, wet?: number): void;
}

export function createStreetLights(layout: WorldLayout): StreetLights {
  const root = new Group();
  const sites = lampSites(layout);
  const headMaterial = new MeshBasicMaterial({ color: SODIUM });
  const texture = poolTexture();
  const pools = poolMaterial(texture);
  /** No halo is drawn larger than this many pixels, however close the lamp or thick the haze. */
  const HALO_LIMIT = 170;
  // A soft glow round each lamp head, always facing the camera: small in clear air, wide in haze.
  const halos = new PointsMaterial({ map: texture, color: SODIUM, size: 1.5, sizeAttenuation: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
  // Points grow without limit as the camera nears them: cap the size, so driving under a lamp never washes out the screen.
  halos.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>\n  gl_PointSize = min( gl_PointSize, ${HALO_LIMIT.toFixed(1)} );`);
  };
  if (sites.length > 0) {
    const pole = new InstancedMesh(new CylinderGeometry(0.09, 0.13, POLE_HEIGHT, 6), surface('#3b3e44', { roughness: 0.6, metalness: 0.4 }), sites.length);
    const head = new InstancedMesh(new BoxGeometry(0.5, 0.14, 1.1), headMaterial, sites.length);
    const pool = new InstancedMesh(new PlaneGeometry(POOL_SIZE, POOL_SIZE).rotateX(-Math.PI / 2), pools, sites.length);
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const one = new Vector3(1, 1, 1);
    const at = new Vector3();
    sites.forEach((site, i) => {
      pole.setMatrixAt(i, matrix.makeTranslation(site.x, POLE_HEIGHT / 2, site.z));
      // The head reaches from the pole out over the road.
      turn.setFromAxisAngle(up, Math.atan2(site.poolX - site.x, site.poolZ - site.z));
      at.set(site.x, POLE_HEIGHT, site.z).add(new Vector3(0, 0, 0.5).applyQuaternion(turn));
      head.setMatrixAt(i, matrix.compose(at, turn, one));
      pool.setMatrixAt(i, matrix.makeTranslation(site.poolX, 0.03, site.poolZ));
    });
    // Pools are drawn after the ground they light.
    pool.renderOrder = 10;
    pole.castShadow = true;
    const heads = new Float32Array(sites.length * 3);
    sites.forEach((site, i) => heads.set([site.x + (site.poolX - site.x) * 0.15, POLE_HEIGHT, site.z + (site.poolZ - site.z) * 0.15], i * 3));
    const halo = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(heads, 3)), halos);
    halo.renderOrder = 11;
    root.add(pole, head, pool, halo);
  }
  const sodium = new Color(SODIUM);
  return {
    root,
    setGlow(glow, haze = 0, wet = 0) {
      const lit = Math.min(1, Math.max(0, (glow - 0.15) / 0.5));
      headMaterial.color.copy(sodium).multiplyScalar(0.25 + 1.6 * lit);
      pools.color.copy(sodium).multiplyScalar(0.55 * lit * (1 + 0.6 * wet));
      halos.size = 1.5 + 5 * haze;
      halos.color.copy(sodium).multiplyScalar(lit * (0.5 + 0.3 * haze));
    },
  };
}
