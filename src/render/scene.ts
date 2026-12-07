import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  Texture,
  type Material,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { headingOf, VEHICLE_SPECS, type Snapshot, type VehicleState, type WorldLayout } from '../sim';
import { createCarModel, setVehicleGlow, type CarModel } from './car-model';
import type { Look } from './character-rig';
import { codeBuiltModels, type ModelSource } from './models';
import { createPedestrianLayer } from './pedestrian-view';
import { createProtagonistModel } from './protagonist-model';
import { chaseTarget, dampFactor } from './chase-camera';
import { createIslandView } from './island-view';
import { createJobBeacons } from './job-beacons';
import { gradeAt } from './palette';
import { pixelRatioFor, QUALITY_PRESETS } from './quality';
import type { Quality } from '../app/settings';
import { lookFor } from './pedestrian-view';
import { OUTFIT_LOOKS } from './protagonist-model';

const CAMERA_FOLLOW_RATE = 7;
const ON_FOOT_FRAMING = { distance: 4.2, height: 1.9 } as const;
const CAMERA_FOV_RATE = 3;

/** Brine Key police uniform: navy shirt, black trousers, peaked cap. */
const OFFICER: Look = {
  skin: '#c68642',
  hair: '#1d1a20',
  hairStyle: 'police-cap',
  top: '#1d3557',
  garment: 'uniform',
  bottom: '#111216',
  shoes: '#111216',
  accent: '#e9c46a',
};

/** Who sits at the wheel of `vehicle`: an id that changes only when the person (or Rosa's outfit) does. */
function driverOf(vehicle: VehicleState, snapshot: Snapshot): string | null {
  switch (vehicle.driver) {
    case 'protagonist':
      return snapshot.protagonist.outfit;
    case 'police':
      return 'officer';
    case 'traffic':
      return 'local';
    default:
      return null;
  }
}

/** How the driver named by `driverOf` is dressed. */
function driverLook(vehicle: VehicleState, snapshot: Snapshot): Look {
  if (vehicle.driver === 'protagonist') return OUTFIT_LOOKS[snapshot.protagonist.outfit];
  if (vehicle.driver === 'police') return OFFICER;
  return lookFor(vehicle.id + 1000);
}

export interface WorldView {
  /** Draw a frame blended `alpha` of the way from `previous` to `current`, `frameSeconds` after the last one. */
  render(previous: Snapshot, current: Snapshot, alpha: number, frameSeconds: number): void;
  resize(width: number, height: number): void;
  /** Change the graphics quality now (antialiasing follows from the next Night). */
  setQuality(quality: Quality): void;
  /** What the last frame cost and what the GPU holds now, for the settings and leak tests. */
  stats(): FrameStats;
  dispose(): void;
}


/** Draw calls of the last frame, and the geometries, textures and shader programs alive on the GPU. */
export interface FrameStats {
  readonly calls: number;
  readonly triangles: number;
  readonly pixelRatio: number;
  readonly geometries: number;
  readonly textures: number;
  readonly programs: number;
}

export interface WorldViewOptions {
  /**
   * Hold the colour grade at this point of the Night (0 dusk, 0.5 midnight, 1 dawn) whatever the
   * clock says: for screenshots and filming. Presentation only; the Night itself runs as normal.
   */
  readonly gradeAt?: number;
  readonly quality?: Quality;
  /** Where vehicles and people come from: the code-built ones unless another source is given. */
  readonly models?: ModelSource;
}

/** Presentation only: reads snapshots, never changes the simulation (ADR-0005). */
export function createWorldView(canvas: HTMLCanvasElement, layout: WorldLayout, options: WorldViewOptions = {}): WorldView {
  let preset = QUALITY_PRESETS[options.quality ?? 'medium'];
  const renderer = new WebGLRenderer({ canvas, antialias: preset.antialias });
  renderer.setPixelRatio(pixelRatioFor(options.quality ?? 'medium', window.devicePixelRatio));
  let size = { width: 1, height: 1 };

  const scene = new Scene();
  const sky = new Color();
  scene.background = sky;
  const fog = new Fog(sky, 120, 520);
  scene.fog = fog;
  const ambient = new HemisphereLight('#ffe3d3', '#203040', 1.4);
  scene.add(ambient);
  // A low sun from the west at dusk, the moon at night: long, raking light for the toon bands.
  const sun = new DirectionalLight('#ffd1b8', 1.2);
  sun.position.set(-60, 45, -25);
  scene.add(sun);

  const island = createIslandView(layout);
  scene.add(island.root);
  island.showProps(preset.props);

  const cars = new Map<number, CarModel>();
  const models = options.models ?? codeBuiltModels;
  const rosa = createProtagonistModel(models);
  scene.add(rosa.root);
  const people = createPedestrianLayer(models);
  scene.add(people.root);
  const beacons = createJobBeacons();
  scene.add(beacons.root);
  let time = 0;

  // A near plane of 0.5 m (not 0.1) gives the depth buffer far more precision at distance.
  const camera = new PerspectiveCamera(62, 1, 0.5, preset.far);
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
          model = createCarModel(vehicle, models);
          cars.set(vehicle.id, model);
          scene.add(model.root);
        }
        const near = Math.hypot(vehicle.position.x - subject.x, vehicle.position.z - subject.z) < preset.drawDistance;
        model.root.visible = near;
        if (near) {
          model.update(previousById.get(vehicle.id) ?? vehicle, vehicle, alpha, time, onCall.has(vehicle.id));
          model.seat(driverOf(vehicle, current), () => driverLook(vehicle, current));
        }
      });
      // Traffic that drove out of range is gone from the simulation: drop its model too.
      cars.forEach((model, id) => {
        if (present.has(id)) return;
        scene.remove(model.root);
        model.dispose();
        cars.delete(id);
      });
      people.update(previous.pedestrians, current.pedestrians, alpha, frameSeconds, subject);
      rosa.update(previous.protagonist, current.protagonist, alpha, frameSeconds);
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

      const grade = gradeAt(options.gradeAt ?? current.nightProgress);
      sky.set(grade.sky);
      fog.color.copy(sky);
      fog.near = grade.fogNear * preset.fogScale;
      fog.far = grade.fogFar * preset.fogScale;
      ambient.color.set(grade.skyLight);
      ambient.groundColor.set(grade.groundLight);
      ambient.intensity = grade.ambient;
      sun.color.set(grade.sun);
      sun.intensity = grade.sunIntensity;
      island.update(time, grade);
      setVehicleGlow(grade.glow);
      renderer.render(scene, camera);
    },
    setQuality(next) {
      preset = QUALITY_PRESETS[next];
      renderer.setPixelRatio(pixelRatioFor(next, window.devicePixelRatio));
      renderer.setSize(size.width, size.height, false);
      island.showProps(preset.props);
      camera.far = preset.far;
      camera.updateProjectionMatrix();
    },
    stats() {
      const { render, memory, programs } = renderer.info;
      return {
        calls: render.calls,
        triangles: render.triangles,
        pixelRatio: renderer.getPixelRatio(),
        geometries: memory.geometries,
        textures: memory.textures,
        programs: programs?.length ?? 0,
      };
    },
    resize(width, height) {
      size = { width, height };
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    dispose() {
      beacons.dispose();
      // Free every buffer, program and texture this Night uploaded. Shared geometry and materials
      // are safe to dispose: three.js uploads them again if the next Night draws them.
      scene.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        if (node instanceof InstancedMesh) node.dispose();
        node.geometry.dispose();
        (Array.isArray(node.material) ? node.material : [node.material]).forEach((material: Material) => {
          Object.values(material).forEach((value) => {
            if (value instanceof Texture) value.dispose();
          });
          material.dispose();
        });
      });
      renderer.dispose();
    },
  };
}
