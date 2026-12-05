import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { wheelMountPoints, type VehicleSpec, type VehicleState } from '../sim';

export interface CarModel {
  readonly root: Group;
  /** Place the car blended `alpha` of the way between two vehicle states. */
  update(previous: VehicleState, current: VehicleState, alpha: number): void;
}

const BODY_COLOUR = '#2ec4b6';
const CABIN_COLOUR = '#1b6f7a';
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

/** A blocky placeholder car (the art pass replaces it in ticket 17) that mirrors the physics state. */
export function createCarModel(spec: VehicleSpec): CarModel {
  const h = spec.halfExtents;
  const root = new Group();

  const body = new Mesh(new BoxGeometry(h.x * 2, h.y * 2, h.z * 2), new MeshLambertMaterial({ color: BODY_COLOUR }));
  const cabin = new Mesh(new BoxGeometry(h.x * 1.6, h.y * 1.4, h.z), new MeshLambertMaterial({ color: CABIN_COLOUR }));
  cabin.position.set(0, h.y * 1.6, -h.z * 0.1);
  const tailLights = new Mesh(new BoxGeometry(h.x * 1.7, 0.12, 0.05), new MeshLambertMaterial({ color: LIGHT_COLOUR, emissive: LIGHT_COLOUR }));
  tailLights.position.set(0, h.y * 0.4, -h.z - 0.03);
  root.add(body, cabin, tailLights);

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

  return {
    root,
    update(previous, current, alpha) {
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
