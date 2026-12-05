import {
  BoxGeometry,
  Color,
  DirectionalLight,
  Fog,
  GridHelper,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { VEHICLE_SPECS, type Snapshot, type WorldLayout } from '../sim';
import { createCarModel } from './car-model';
import { chaseTarget, dampFactor } from './chase-camera';
import { skyColour } from './palette';

const CAMERA_FOLLOW_RATE = 7;
const CAMERA_FOV_RATE = 3;

export interface WorldView {
  /** Draw a frame blended `alpha` of the way from `previous` to `current`, `frameSeconds` after the last one. */
  render(previous: Snapshot, current: Snapshot, alpha: number, frameSeconds: number): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

function headingOf(q: { readonly x: number; readonly y: number; readonly z: number; readonly w: number }): number {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
}

function addLayout(scene: Scene, layout: WorldLayout): void {
  const size = layout.groundHalfSize * 2;
  const ground = new Mesh(new PlaneGeometry(size, size), new MeshLambertMaterial({ color: '#2b3a42' }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const grid = new GridHelper(size, size / 5, '#ff6b9a', '#3d5561');
  grid.position.y = 0.01;
  scene.add(grid);

  const blockMaterial = new MeshLambertMaterial({ color: '#f4a261' });
  layout.obstacles.forEach(({ centre, halfExtents, yaw }) => {
    const block = new Mesh(new BoxGeometry(halfExtents.x * 2, halfExtents.y * 2, halfExtents.z * 2), blockMaterial);
    block.position.set(centre.x, centre.y, centre.z);
    block.rotation.y = yaw;
    scene.add(block);
  });
}

/** Presentation only: reads snapshots, never changes the simulation (ADR-0005). */
export function createWorldView(canvas: HTMLCanvasElement, layout: WorldLayout): WorldView {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new Scene();
  const sky = new Color();
  scene.background = sky;
  scene.fog = new Fog(sky, 80, 320);
  scene.add(new HemisphereLight('#ffe3d3', '#203040', 1.4));
  const sun = new DirectionalLight('#ffd1b8', 1.2);
  sun.position.set(-40, 60, -30);
  scene.add(sun);

  addLayout(scene, layout);

  const spec = VEHICLE_SPECS.hatchback;
  const car = createCarModel(spec);
  scene.add(car.root);

  const camera = new PerspectiveCamera(62, 1, 0.1, 800);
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
