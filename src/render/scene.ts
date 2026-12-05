import {
  BoxGeometry,
  Color,
  ConeGeometry,
  Fog,
  GridHelper,
  Group,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Snapshot } from '../sim';
import { skyColour } from './palette';

const CAMERA_DISTANCE = 12;
const CAMERA_HEIGHT = 5;

export interface WorldView {
  /** Draw a frame blended `alpha` of the way from `previous` to `current`. */
  render(previous: Snapshot, current: Snapshot, alpha: number): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function createProbeMesh(): Group {
  const body = new Mesh(new BoxGeometry(1.8, 1, 4), new MeshLambertMaterial({ color: '#2ec4b6' }));
  body.position.y = 0.5;
  const nose = new Mesh(new ConeGeometry(0.5, 1.2, 8), new MeshLambertMaterial({ color: '#ff6b9a' }));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.6, 2.4);
  const group = new Group();
  group.add(body, nose);
  return group;
}

/** Presentation only: reads snapshots, never changes the simulation (ADR-0005). */
export function createWorldView(canvas: HTMLCanvasElement): WorldView {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new Scene();
  const sky = new Color();
  scene.background = sky;
  scene.fog = new Fog(sky, 60, 220);

  scene.add(new HemisphereLight('#ffe3d3', '#203040', 1.6));

  const ground = new Mesh(new PlaneGeometry(1000, 1000), new MeshLambertMaterial({ color: '#2b3a42' }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const grid = new GridHelper(1000, 200, '#ff6b9a', '#3d5561');
  grid.position.y = 0.01;
  scene.add(grid);

  const probe = createProbeMesh();
  scene.add(probe);

  const camera = new PerspectiveCamera(60, 1, 0.1, 500);
  const lookAt = new Vector3();

  return {
    render(previous, current, alpha) {
      const x = lerp(previous.probe.position.x, current.probe.position.x, alpha);
      const z = lerp(previous.probe.position.z, current.probe.position.z, alpha);
      const heading = lerp(previous.probe.heading, current.probe.heading, alpha);

      probe.position.set(x, 0, z);
      probe.rotation.y = heading;

      camera.position.set(
        x - Math.sin(heading) * CAMERA_DISTANCE,
        CAMERA_HEIGHT,
        z - Math.cos(heading) * CAMERA_DISTANCE,
      );
      camera.lookAt(lookAt.set(x, 1, z));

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
