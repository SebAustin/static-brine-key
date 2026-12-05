import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { headingOf, VEHICLE_SPECS, type Snapshot, type WorldLayout } from '../sim';
import { createCarModel, type CarModel } from './car-model';
import { createPedestrianLayer } from './pedestrian-view';
import { createProtagonistModel } from './protagonist-model';
import { chaseTarget, dampFactor } from './chase-camera';
import { createIslandView } from './island-view';
import { createJobBeacons } from './job-beacons';
import { skyColour } from './palette';

const CAMERA_FOLLOW_RATE = 7;
/** Vehicles further than this from the camera's subject are hidden and not updated. */
const DRAW_DISTANCE = 260;
const ON_FOOT_FRAMING = { distance: 4.2, height: 1.9 } as const;
const CAMERA_FOV_RATE = 3;

export interface WorldView {
  /** Draw a frame blended `alpha` of the way from `previous` to `current`, `frameSeconds` after the last one. */
  render(previous: Snapshot, current: Snapshot, alpha: number, frameSeconds: number): void;
  resize(width: number, height: number): void;
  dispose(): void;
}


/** Presentation only: reads snapshots, never changes the simulation (ADR-0005). */
export function createWorldView(canvas: HTMLCanvasElement, layout: WorldLayout): WorldView {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new Scene();
  const sky = new Color();
  scene.background = sky;
  scene.fog = new Fog(sky, 120, 520);
  scene.add(new HemisphereLight('#ffe3d3', '#203040', 1.4));
  const sun = new DirectionalLight('#ffd1b8', 1.2);
  sun.position.set(-40, 60, -30);
  scene.add(sun);

  scene.add(createIslandView(layout));

  const cars = new Map<number, CarModel>();
  const rosa = createProtagonistModel();
  scene.add(rosa.root);
  const people = createPedestrianLayer();
  scene.add(people.root);
  const beacons = createJobBeacons();
  scene.add(beacons.root);
  let time = 0;

  // A near plane of 0.5 m (not 0.1) gives the depth buffer far more precision at distance.
  const camera = new PerspectiveCamera(62, 1, 0.5, 1200);
  const eye = new Vector3();
  const lookAt = new Vector3();
  const goalEye = new Vector3();
  const goalLook = new Vector3();
  let placed = false;

  return {
    render(previous, current, alpha, frameSeconds) {
      time += frameSeconds;
      const subject = current.protagonist.position;
      const previousById = new Map(previous.vehicles.map((v) => [v.id, v]));
      const onCall = new Set(current.police.filter((p) => p.mode !== 'patrol').map((p) => p.vehicleId));
      const present = new Set<number>();
      current.vehicles.forEach((vehicle) => {
        present.add(vehicle.id);
        let model = cars.get(vehicle.id);
        if (!model) {
          model = createCarModel(vehicle);
          cars.set(vehicle.id, model);
          scene.add(model.root);
        }
        const near = Math.hypot(vehicle.position.x - subject.x, vehicle.position.z - subject.z) < DRAW_DISTANCE;
        model.root.visible = near;
        if (near) model.update(previousById.get(vehicle.id) ?? vehicle, vehicle, alpha, time, onCall.has(vehicle.id));
      });
      // Traffic that drove out of range is gone from the simulation: drop its model too.
      cars.forEach((model, id) => {
        if (present.has(id)) return;
        scene.remove(model.root);
        cars.delete(id);
      });
      people.update(previous.pedestrians, current.pedestrians, alpha);
      rosa.update(previous.protagonist, current.protagonist, alpha);
      beacons.update(current, time);

      const driving = current.vehicle;
      const drivenModel = driving ? cars.get(driving.id) : undefined;
      const goal = drivenModel
        ? chaseTarget({
            position: drivenModel.root.position,
            heading: headingOf(drivenModel.root.quaternion),
            speed: driving!.speed,
            topSpeed: VEHICLE_SPECS[driving!.type].topSpeed,
          })
        : chaseTarget({
            position: { ...rosa.root.position, y: rosa.root.position.y + 0.9 },
            heading: rosa.root.rotation.y,
            speed: 0,
            topSpeed: 1,
            ...ON_FOOT_FRAMING,
          });
      goalEye.set(goal.eye.x, goal.eye.y, goal.eye.z);
      goalLook.set(goal.lookAt.x, goal.lookAt.y, goal.lookAt.z);
      if (placed) {
        eye.lerp(goalEye, dampFactor(CAMERA_FOLLOW_RATE, frameSeconds));
        lookAt.lerp(goalLook, dampFactor(CAMERA_FOLLOW_RATE * 1.5, frameSeconds));
        camera.fov += (goal.fov - camera.fov) * dampFactor(CAMERA_FOV_RATE, frameSeconds);
      } else {
        eye.copy(goalEye);
        lookAt.copy(goalLook);
        camera.fov = goal.fov;
        placed = true;
      }
      camera.position.copy(eye);
      camera.lookAt(lookAt);
      camera.updateProjectionMatrix();

      skyColour(current.nightProgress, sky);
      scene.fog?.color.copy(sky);
      renderer.render(scene, camera);
    },
    resize(width, height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    dispose() {
      beacons.dispose();
      renderer.dispose();
    },
  };
}
