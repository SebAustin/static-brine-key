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
import { createCarModel } from './car-model';
import { chaseTarget, dampFactor } from './chase-camera';
import { createIslandView } from './island-view';
import { skyColour } from './palette';

const CAMERA_FOLLOW_RATE = 7;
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

  const spec = VEHICLE_SPECS.hatchback;
  const car = createCarModel(spec);
  scene.add(car.root);

  // A near plane of 0.5 m (not 0.1) gives the depth buffer far more precision at distance.
  const camera = new PerspectiveCamera(62, 1, 0.5, 1200);
  const eye = new Vector3();
  const lookAt = new Vector3();
  const goalEye = new Vector3();
  const goalLook = new Vector3();
  let placed = false;

  return {
    render(previous, current, alpha, frameSeconds) {
      car.update(previous.vehicle, current.vehicle, alpha);

      const goal = chaseTarget({
        position: car.root.position,
        heading: headingOf(car.root.quaternion),
        speed: current.vehicle.speed,
        topSpeed: spec.topSpeed,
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
      renderer.dispose();
    },
  };
}
