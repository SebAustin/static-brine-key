import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  Points,
  SpotLight,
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
import { codeBuiltModels, shedDetail, type ModelSource } from './models';
import { createPedestrianLayer } from './pedestrian-view';
import { createProtagonistModel } from './protagonist-model';
import { chaseTarget, dampFactor } from './chase-camera';
import { createIslandView } from './island-view';
import { createJobBeacons } from './job-beacons';
import { gradeAt } from './palette';
import { pixelRatioFor, QUALITY_PRESETS, type QualityPreset } from './quality';
import { createRain } from './rain';
import { setWear } from './grain';
import { createFrameWatch, createPost, type Post } from './post';
import { createSky } from './sky';
import { weathered, weatherLook } from './weather-look';
import type { Quality } from '../app/settings';
import { lookFor } from './pedestrian-view';
import { OUTFIT_LOOKS } from './protagonist-model';

const CAMERA_FOLLOW_RATE = 7;
const ON_FOOT_FRAMING = { distance: 4.2, height: 1.9 } as const;
const CAMERA_FOV_RATE = 3;
/** The sun and moon's shadows cover this far around Rosa, in metres; the light itself sits further out. */
const SHADOW_REACH = 70;
const SUN_DISTANCE = 160;
/** How bright the whole picture is before tone mapping rolls the highlights off. */
const EXPOSURE = 1.05;
/** How much of the sky smooth surfaces mirror. */
const REFLECTION_STRENGTH = 0.7;
/** Rosa's own headlights really light the road and what she drives at. */
const HEADLIGHT_POWER = 450;

/** Every solid, lit thing under `root` casts a shadow and takes one. */
function shade(root: Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh) || node.castShadow) return;
    const material = Array.isArray(node.material) ? node.material[0] : node.material;
    if (!(material instanceof MeshStandardMaterial)) return;
    node.receiveShadow = true;
    // Flat ground (land, roads, water) has nothing to cast, and is most of the island's triangles.
    node.geometry.boundingBox ?? node.geometry.computeBoundingBox();
    const box = node.geometry.boundingBox;
    const flat = box !== null && box.max.y - box.min.y < 0.05;
    node.castShadow = !material.transparent && !flat;
  });
}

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

  // Bright lamps and the low sun roll off toward white instead of clipping (ADR-0007).
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // A frame may be several passes (see post.ts): count them all, from the start of each frame.
  renderer.info.autoReset = false;

  const scene = new Scene();
  const horizon = new Color();
  scene.background = horizon;
  const fog = new Fog(horizon, 120, 520);
  scene.fog = fog;
  const sky = createSky();
  scene.add(sky.dome);
  const rain = createRain();
  scene.add(rain.mesh);
  const rainLight = new Color();
  const ambient = new HemisphereLight('#ffe3d3', '#203040', 1.4);
  scene.add(ambient);
  // A low sun from the west at dusk, the moon at night: its shadows follow Rosa around the island.
  const sun = new DirectionalLight('#ffd1b8', 1.2);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -SHADOW_REACH;
  sun.shadow.camera.right = sun.shadow.camera.top = SHADOW_REACH;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = SUN_DISTANCE * 2;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);
  const headlights = new SpotLight('#ffe6c0', 0, 60, 0.5, 0.6, 1.6);
  scene.add(headlights, headlights.target);
  const ahead = new Vector3();
  const toSun = new Vector3();
  const lightRight = new Vector3();
  const lightUp = new Vector3();
  const centre = new Vector3();
  const UP = new Vector3(0, 1, 0);

  /** Shadows and reflections are the two costs a preset can switch off. */
  const applyLighting = (next: QualityPreset): void => {
    sun.castShadow = next.shadows > 0;
    if (sun.shadow.mapSize.x !== next.shadows) {
      // A new size, or none at all: free the old map either way.
      if (next.shadows > 0) sun.shadow.mapSize.set(next.shadows, next.shadows);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    scene.environmentIntensity = REFLECTION_STRENGTH;
    if (!next.reflections) scene.environment = null;
  };
  applyLighting(preset);

  const island = createIslandView(layout);
  scene.add(island.root);
  shade(island.root);
  island.showProps(preset.props);

  const cars = new Map<number, CarModel>();
  const models = options.models ?? codeBuiltModels;
  const rosa = createProtagonistModel(models);
  scene.add(rosa.root);
  shade(rosa.root);
  const people = createPedestrianLayer(models);
  scene.add(people.root);
  const beacons = createJobBeacons();
  scene.add(beacons.root);
  let time = 0;
  let shadedAt = -1;

  // A near plane of 0.5 m (not 0.1) gives the depth buffer far more precision at distance.
  const camera = new PerspectiveCamera(62, 1, 0.5, preset.far);
  let post: Post | null = null;
  let postLevel = 'none';
  /** Match the frame's finishing passes to the quality in force. */
  // A machine that cannot hold a playable frame rate with them on goes without, for the rest of the Night.
  const watch = createFrameWatch();
  const applyPost = (): void => {
    setWear(preset.wear && !watch.slow);
    const wanted = watch.slow ? 'none' : preset.post;
    if (postLevel !== wanted) {
      post?.dispose();
      post = wanted === 'none' ? null : createPost(renderer, scene, camera, wanted, preset.antialias);
      postLevel = wanted;
    }
    post?.resize(size.width, size.height, renderer.getPixelRatio());
  };
  applyPost();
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
          shade(model.root);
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
      // People and drivers come and go: pick up the new ones twice a second rather than every frame.
      if (time - shadedAt > 0.5) {
        shadedAt = time;
        shade(people.root);
        // Rosa's figure is rebuilt when she changes clothes.
        shade(rosa.root);
        cars.forEach((model) => shade(model.root));
      }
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

      const look = weatherLook(current.weather, current.rain, current.nightProgress);
      const grade = weathered(gradeAt(options.gradeAt ?? current.nightProgress), look);
      horizon.set(grade.sky);
      fog.color.copy(horizon);
      sky.update(grade, eye, look.haze);
      // Drops catch the sky's light by day and the lamps' at night.
      rain.update(time, eye, preset.rain ? look.rain : 0, rainLight.set(grade.skyLight).lerp(horizon, 0.3).multiplyScalar(0.5 + 0.9 * grade.glow));
      if (preset.reflections) scene.environment = sky.reflection(renderer, options.gradeAt ?? current.nightProgress, look.haze);
      fog.near = grade.fogNear * preset.fogScale;
      fog.far = grade.fogFar * preset.fogScale;
      ambient.color.set(grade.skyLight);
      ambient.groundColor.set(grade.groundLight);
      ambient.intensity = grade.ambient;
      sun.color.set(grade.sun);
      sun.intensity = grade.sunIntensity;
      // Move the shadows with Rosa in whole shadow-map pixels, measured across the light, so their
      // edges hold still on the ground instead of crawling as she moves.
      toSun.set(...grade.sunFrom);
      lightRight.crossVectors(UP, toSun).normalize();
      lightUp.crossVectors(toSun, lightRight);
      const texel = (SHADOW_REACH * 2) / Math.max(1, sun.shadow.mapSize.x);
      centre.set(subject.x, 0, subject.z);
      const across = Math.round(centre.dot(lightRight) / texel) * texel - centre.dot(lightRight);
      const along = Math.round(centre.dot(lightUp) / texel) * texel - centre.dot(lightUp);
      centre.addScaledVector(lightRight, across).addScaledVector(lightUp, along);
      sun.target.position.copy(centre);
      sun.position.copy(centre).addScaledVector(toSun, SUN_DISTANCE);
      if (drivenModel) {
        ahead.set(0, 0, 1).applyQuaternion(drivenModel.root.quaternion);
        headlights.position.copy(drivenModel.root.position).addScaledVector(ahead, 1.6);
        headlights.position.y += 0.3;
        headlights.target.position.copy(drivenModel.root.position).addScaledVector(ahead, 22);
        headlights.target.position.y -= 0.6;
      }
      headlights.intensity = drivenModel ? HEADLIGHT_POWER * Math.min(1, Math.max(0, (grade.glow - 0.15) / 0.5)) : 0;
      island.update(time, grade, look);
      setVehicleGlow(grade.glow);
      renderer.info.reset();
      if (post) {
        post.render(time);
        watch.frame(frameSeconds);
        if (watch.slow) {
          applyPost();
          shedDetail();
        }
      } else renderer.render(scene, camera);
    },
    setQuality(next) {
      preset = QUALITY_PRESETS[next];
      renderer.setPixelRatio(pixelRatioFor(next, window.devicePixelRatio));
      renderer.setSize(size.width, size.height, false);
      applyPost();
      island.showProps(preset.props);
      applyLighting(preset);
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
      post?.resize(width, height, renderer.getPixelRatio());
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    dispose() {
      post?.dispose();
      beacons.dispose();
      sky.dispose();
      rain.dispose();
      sun.shadow.map?.dispose();
      // Free every buffer, program and texture this Night uploaded. Shared geometry and materials
      // are safe to dispose: three.js uploads them again if the next Night draws them.
      scene.traverse((node) => {
        // Meshes, and the lamp halos (points): anything that holds a geometry and a material.
        if (!(node instanceof Mesh || node instanceof Points)) return;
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
