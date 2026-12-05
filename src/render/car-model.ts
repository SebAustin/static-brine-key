import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { VEHICLE_SPECS, wheelMountPoints, type VehicleState } from '../sim';
import { PAINT } from './vehicle-colours';

export interface CarModel {
  readonly root: Group;
  /** Place the car blended `alpha` of the way between two vehicle states, `time` seconds into the Night. */
  update(previous: VehicleState, current: VehicleState, alpha: number, time: number): void;
}

const WRECK_COLOUR = new Color('#2a2523');
const CABIN_COLOUR = '#1d2a33';
/** Damage above which smoke starts to pour from the bonnet. */
const SMOKE_FROM = 0.5;
const LIGHT_COLOUR = '#ff6b9a';
const TYRE_COLOUR = '#1a1d22';

function createWheel(radius: number): { pivot: Group; spinner: Mesh } {
  const tyre = new Mesh(new CylinderGeometry(radius, radius, 0.28, 14), new MeshLambertMaterial({ color: TYRE_COLOUR }));
  tyre.rotation.z = Math.PI / 2;
  const spinner = new Mesh();
  spinner.add(tyre);
  const pivot = new Group();
  pivot.add(spinner);
  return { pivot, spinner };
}

function createSmoke(): Group {
  const smoke = new Group();
  const material = new MeshLambertMaterial({ color: '#3b3b3b', transparent: true, opacity: 0.55, depthWrite: false });
  for (let i = 0; i < 5; i++) {
    const puff = new Mesh(new SphereGeometry(0.35 + i * 0.08, 7, 5), material);
    puff.position.set((i % 2) * 0.2 - 0.1, 0.3 + i * 0.35, 0);
    smoke.add(puff);
  }
  smoke.visible = false;
  return smoke;
}

/**
 * A blocky placeholder vehicle (the art pass replaces it in ticket 17) that mirrors the physics state:
 * its type sets the shape, its paint the colour; damage darkens it and makes it smoke.
 */
export function createCarModel(vehicle: Pick<VehicleState, 'type' | 'colour'>): CarModel {
  const spec = VEHICLE_SPECS[vehicle.type];
  const h = spec.halfExtents;
  const root = new Group();
  const paint = new Color(PAINT[vehicle.colour]);
  const bodyMaterial = new MeshLambertMaterial({ color: paint.clone() });

  const body = new Mesh(new BoxGeometry(h.x * 2, h.y * 2, h.z * 2), bodyMaterial);
  const cabin = new Mesh(new BoxGeometry(h.x * 1.6, h.y * 1.4, h.z), new MeshLambertMaterial({ color: CABIN_COLOUR }));
  cabin.position.set(0, h.y * 1.6, -h.z * 0.1);
  const tailLights = new Mesh(new BoxGeometry(h.x * 1.7, 0.12, 0.05), new MeshLambertMaterial({ color: LIGHT_COLOUR, emissive: LIGHT_COLOUR }));
  tailLights.position.set(0, h.y * 0.4, -h.z - 0.03);
  const smoke = createSmoke();
  smoke.position.set(0, h.y, h.z * 0.6);
  root.add(body, cabin, tailLights, smoke);

  const mounts = wheelMountPoints(spec);
  const wheels = mounts.map((mount) => {
    const wheel = createWheel(spec.wheelRadius);
    wheel.pivot.position.set(mount.x, mount.y, mount.z);
    root.add(wheel.pivot);
    return wheel;
  });

  const from = new Quaternion();
  const to = new Quaternion();
  const position = new Vector3();
  const target = new Vector3();

  let shownDamage = -1;

  return {
    root,
    update(previous, current, alpha, time) {
      if (current.damage !== shownDamage) {
        shownDamage = current.damage;
        bodyMaterial.color.copy(paint).lerp(WRECK_COLOUR, current.damage * 0.7);
        smoke.visible = current.damage > SMOKE_FROM;
      }
      if (smoke.visible) {
        smoke.children.forEach((puff, i) => {
          puff.position.y = 0.3 + ((time * 1.4 + i * 0.35) % 1.8);
          puff.scale.setScalar(0.6 + (current.damage - SMOKE_FROM) * 1.5);
        });
      }

      target.set(current.position.x, current.position.y, current.position.z);
      position.set(previous.position.x, previous.position.y, previous.position.z).lerp(target, alpha);
      root.position.copy(position);
      from.set(previous.rotation.x, previous.rotation.y, previous.rotation.z, previous.rotation.w);
      to.set(current.rotation.x, current.rotation.y, current.rotation.z, current.rotation.w);
      root.quaternion.slerpQuaternions(from, to, alpha);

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
