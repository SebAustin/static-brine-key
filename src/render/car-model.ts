import { BoxGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3, type Material, type MeshStandardMaterial } from 'three';
import { VEHICLE_SPECS, wheelMountPoints, type VehicleState } from '../sim';
import type { Look } from './character-rig';
import { merge, part } from './kit';
import { poolMaterial, poolTexture } from './street-lights';
import { painted, surface } from './surface';
import { PAINT } from './vehicle-colours';
import { codeBuiltModels, isDetailShed, type Figure, type Finish, type ModelSource, type VehiclePart } from './models';
import { tintedPaint } from './paint-tint';

export interface CarModel {
  readonly root: Group;
  /**
   * Place the car blended `alpha` of the way between two vehicle states, `time` seconds into the
   * Night. `siren` flashes a police car's light bar.
   */
  update(previous: VehicleState, current: VehicleState, alpha: number, time: number, siren?: boolean): void;
  /**
   * Who sits at the wheel: `driver` names them (null: nobody) and `look` dresses them. The look is
   * only asked for when the driver changes.
   */
  seat(driver: string | null, look: () => Look): void;
  /** Free what this car alone owns (its paint, lamps and driver), once it has left the scene. */
  dispose(): void;
}

const WRECK_COLOUR = new Color('#2a2523');
/** Damage above which smoke starts to pour from the bonnet. */
const SMOKE_FROM = 0.5;

/** Head and tail lights are shared by every car, so the whole island's lights follow the Night at once. */
// Unlit and coloured per vertex: every car's head and tail lights are one mesh, one draw call.
const lightMaterial = new MeshBasicMaterial({ vertexColors: true });
// Dark and mirror-smooth: glass shows the sky and the lamps more than what is behind it.
const glassMaterial = surface('#1c282e', { opacity: 0.72, roughness: 0.05 }, true);
/** Clear-coated paint: glossy, with a little of metal's sheen. */
const PAINT_FINISH = { roughness: 0.32, metalness: 0.35 } as const;
const HEADLIGHT = new Color('#ffe6c0');

/** The light a driven car throws on the road ahead: one shared shape, drawn like a street lamp's pool. */
let beam: { geometry: PlaneGeometry; material: MeshBasicMaterial } | null = null;
let beamGlow = 0;
function headlightBeam(): { geometry: PlaneGeometry; material: MeshBasicMaterial } | null {
  // Nothing to draw on without a page (unit tests build cars without one).
  if (typeof document === 'undefined') return null;
  beam ??= { geometry: new PlaneGeometry(7, 18).rotateX(-Math.PI / 2), material: poolMaterial(poolTexture()) };
  beam.material.color.copy(HEADLIGHT).multiplyScalar(0.22 * beamGlow);
  return beam;
}

/** 0 by day to 1 at night: how brightly every vehicle's lights glow. */
export function setVehicleGlow(glow: number): void {
  // Dimmer in daylight; full brightness at night.
  lightMaterial.color.setScalar(0.6 + glow * 0.9);
  beamGlow = Math.min(1, Math.max(0, (glow - 0.15) / 0.5));
  beam?.material.color.copy(HEADLIGHT).multiplyScalar(0.22 * beamGlow);
}

// A black tyre round a dark steel wheel with a lighter hub: round enough to sit under a realistic body.
const tyreGeometry = merge([
  part(new CylinderGeometry(1, 1, 1, 20), '#16181c', { rotate: [0, 0, Math.PI / 2], scale: [1, 0.28, 1] }),
  part(new CylinderGeometry(0.66, 0.66, 1, 16), '#4b5056', { rotate: [0, 0, Math.PI / 2], scale: [1, 0.3, 1] }),
  part(new CylinderGeometry(0.22, 0.22, 1, 10), '#8a9097', { rotate: [0, 0, Math.PI / 2], scale: [1, 0.32, 1] }),
]);

function createWheel(radius: number): { pivot: Group; spinner: Group } {
  const tyre = new Mesh(tyreGeometry, painted());
  // The tyre's axle runs along x: scale its round faces (y and z) to the wheel radius.
  tyre.scale.set(1, radius, radius);
  const spinner = new Group();
  spinner.add(tyre);
  const pivot = new Group();
  pivot.add(spinner);
  return { pivot, spinner };
}

const puffGeometry = new SphereGeometry(1, 7, 5);
const smokeMaterial = surface('#3b3b3b', { opacity: 0.55 });

function createSmoke(): Group {
  const smoke = new Group();
  for (let i = 0; i < 5; i++) {
    const puff = new Mesh(puffGeometry, smokeMaterial);
    puff.scale.setScalar(0.35 + i * 0.08);
    puff.position.set((i % 2) * 0.2 - 0.1, 0.3 + i * 0.35, 0);
    smoke.add(puff);
  }
  smoke.visible = false;
  return smoke;
}

const barGeometry = new BoxGeometry(1, 1, 1);

function createLightBar(width: number, roof: number): { bar: Group; red: MeshStandardMaterial; blue: MeshStandardMaterial } {
  const red = surface('#7a1420', { glow: true, emissiveIntensity: 0 }, true);
  const blue = surface('#14307a', { glow: true, emissiveIntensity: 0 }, true);
  const bar = new Group();
  [red, blue].forEach((material, i) => {
    const lamp = new Mesh(barGeometry, material);
    lamp.scale.set(width * 0.36, 0.14, 0.3);
    lamp.position.x = (i === 0 ? -1 : 1) * width * 0.19;
    bar.add(lamp);
  });
  bar.position.y = roof + 0.07;
  return { bar, red, blue };
}

/**
 * A vehicle drawn from its type's shape (from `models`) in its paint, mirroring the physics state:
 * damage darkens the paint and makes it smoke, a police car's bar flashes on a call, and whoever is
 * driving sits at the wheel.
 */
export function createCarModel(vehicle: Pick<VehicleState, 'type' | 'colour' | 'owner'>, models: ModelSource = codeBuiltModels): CarModel {
  const spec = VEHICLE_SPECS[vehicle.type];
  const h = spec.halfExtents;
  const police = vehicle.owner === 'police';
  const shape = models.vehicle(vehicle.type, police);
  const root = new Group();
  const paint = new Color(PAINT[vehicle.colour]);
  let shownColour = vehicle.colour;
  const bodyMaterial = surface(paint, PAINT_FINISH, true);
  const finishes: Readonly<Record<Finish, Material>> = { paint: bodyMaterial, trim: painted(), glass: glassMaterial, lights: lightMaterial };
  // A textured body brings its own pictures: its white panels follow the paint (and the damage) in bodyMaterial.
  const textured: Material[] = [];
  const materialFor = (shaped: VehiclePart): Material => {
    if (!shaped.map || shaped.finish !== 'paint') return finishes[shaped.finish];
    const material = tintedPaint(shaped.map, bodyMaterial.color, PAINT_FINISH);
    if (shaped.normalMap) material.normalMap = shaped.normalMap;
    textured.push(material);
    return material;
  };
  let bodyMeshes = shape.parts.map((shaped) => new Mesh(shaped.geometry, materialFor(shaped)));
  root.add(...bodyMeshes);
  /** A textured body gives way to the code-built one, once, when the machine is found too slow for it. */
  const shedTexturedBody = (): void => {
    if (textured.length === 0 || !isDetailShed()) return;
    root.remove(...bodyMeshes);
    textured.forEach((material) => material.dispose());
    textured.length = 0;
    bodyMeshes = codeBuiltModels.vehicle(vehicle.type, police).parts.map((plain) => new Mesh(plain.geometry, finishes[plain.finish]));
    root.add(...bodyMeshes);
  };
  const smoke = createSmoke();
  smoke.position.set(0, h.y, h.z * 0.6);
  root.add(smoke);
  const shared = headlightBeam();
  const road = shared ? new Mesh(shared.geometry, shared.material) : null;
  if (road) {
    road.position.z = h.z + 9;
    road.renderOrder = 10;
    road.visible = false;
    root.add(road);
  }
  const lights = police ? createLightBar(h.x * 2, shape.roof) : null;
  if (lights) root.add(lights.bar);

  const mounts = wheelMountPoints(spec);
  const wheels = mounts.map((mount) => {
    const wheel = createWheel(spec.wheelRadius);
    wheel.pivot.position.set(mount.x, mount.y, mount.z);
    root.add(wheel.pivot);
    return wheel;
  });

  const seatAnchor = new Group();
  seatAnchor.position.set(0, shape.seat.y, shape.seat.z);
  root.add(seatAnchor);
  let driver: { id: string; figure: Figure } | null = null;

  const from = new Quaternion();
  const to = new Quaternion();
  const position = new Vector3();
  const target = new Vector3();

  let shownDamage = -1;

  return {
    root,
    seat(id, look) {
      if ((driver?.id ?? null) === id) return;
      if (driver) {
        seatAnchor.remove(driver.figure.root);
        driver.figure.dispose();
      }
      driver = null;
      if (id === null) return;
      const figure = models.seated(look());
      seatAnchor.add(figure.root);
      driver = { id, figure };
    },
    dispose() {
      driver?.figure.dispose();
      bodyMaterial.dispose();
      textured.forEach((material) => material.dispose());
      lights?.red.dispose();
      lights?.blue.dispose();
    },
    update(previous, current, alpha, time, siren = false) {
      shedTexturedBody();
      if (lights) {
        const phase = siren && Math.floor(time * 6) % 2 === 0;
        lights.red.emissiveIntensity = siren && phase ? 2.2 : 0;
        lights.blue.emissiveIntensity = siren && !phase ? 2.2 : 0;
      }
      // A respray changes the paint under the dirt and dents.
      if (current.colour !== shownColour) {
        shownColour = current.colour;
        paint.set(PAINT[current.colour]);
        shownDamage = -1;
      }
      if (current.damage !== shownDamage) {
        shownDamage = current.damage;
        bodyMaterial.color.copy(paint).lerp(WRECK_COLOUR, current.damage * 0.7);
        smoke.visible = current.damage > SMOKE_FROM;
      }
      if (smoke.visible) {
        smoke.children.forEach((puff, i) => {
          puff.position.y = 0.3 + ((time * 1.4 + i * 0.35) % 1.8);
          puff.scale.setScalar((0.35 + i * 0.08) * (0.6 + (current.damage - SMOKE_FROM) * 1.5));
        });
      }

      target.set(current.position.x, current.position.y, current.position.z);
      position.set(previous.position.x, previous.position.y, previous.position.z).lerp(target, alpha);
      root.position.copy(position);
      from.set(previous.rotation.x, previous.rotation.y, previous.rotation.z, previous.rotation.w);
      to.set(current.rotation.x, current.rotation.y, current.rotation.z, current.rotation.w);
      root.quaternion.slerpQuaternions(from, to, alpha);
      if (road) {
        // Only a car with someone at the wheel has its lights on; the pool lies on the ground under the nose.
        road.visible = current.driver !== null && !current.stalled;
        road.position.y = 0.05 - position.y;
      }

      current.wheels.forEach((state, i) => {
        const wheel = wheels[i];
        const mount = mounts[i];
        if (!wheel || !mount) return;
        wheel.pivot.position.y = mount.y - state.suspensionLength;
        wheel.pivot.rotation.y = state.steering;
        wheel.spinner.rotation.x = state.spin;
      });
    },
  };
}
