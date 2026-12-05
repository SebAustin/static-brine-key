import type { PlayerInput } from './input';
import { approach, clamp, dot, rotate, yawQuat, type Quat, type Vec3 } from './math';
import { RAPIER } from './physics';
import type { Spawn } from './layout';
import type { VehicleSpec } from './vehicle-spec';

export interface WheelState {
  /** Current suspension length, for drawing the wheel at the right height. */
  readonly suspensionLength: number;
  /** Wheel spin angle, radians. */
  readonly spin: number;
  /** Steering angle, radians (positive turns toward +x when facing +z). */
  readonly steering: number;
  readonly inContact: boolean;
}

/** What the rest of the game may know about a vehicle after a tick. */
export interface VehicleState {
  readonly position: Vec3;
  readonly rotation: Quat;
  /** Signed forward speed in m/s: negative when reversing. */
  readonly speed: number;
  /** -1..1, the smoothed steering the driver is applying. */
  readonly steer: number;
  /** True while the rear is sliding noticeably sideways. */
  readonly drifting: boolean;
  /** Front-left, front-right, rear-left, rear-right. */
  readonly wheels: readonly WheelState[];
}

/** The mutable physics handles for one vehicle. Owned and stepped only by the simulation facade. */
export interface VehicleBody {
  readonly spec: VehicleSpec;
  readonly body: RAPIER.RigidBody;
  readonly controller: RAPIER.DynamicRayCastVehicleController;
}

const FRONT = [0, 1] as const;
const REAR = [2, 3] as const;
/** A slide counts as a drift once the car moves this fast and this much of it is sideways. */
const DRIFT_MIN_SPEED = 5;
const DRIFT_MIN_SIDE_SPEED = 2.5;
/** Engine taper exponent: lower keeps more pull near top speed. */
const ENGINE_TAPER = 0.35;
/** Gentle braking with no input, so a parked car stays parked. */
const ROLLING_RESISTANCE = 0.4;
const FORWARD: Vec3 = { x: 0, y: 0, z: 1 };
const RIGHT: Vec3 = { x: 1, y: 0, z: 0 };

export function createVehicleBody(world: RAPIER.World, spec: VehicleSpec, spawn: Spawn): VehicleBody {
  const { halfExtents: h } = spec;
  const rideHeight = spec.wheelRadius + spec.suspensionRestLength + h.y;
  const q = yawQuat(spawn.heading);
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      // Spawn slightly above ride height and let it drop: on tick 0 the wheels cannot yet see the ground.
      .setTranslation(spawn.position.x, rideHeight + 0.2, spawn.position.z)
      .setRotation(q)
      .setCcdEnabled(true)
      .setAngularDamping(0.6)
      .setLinearDamping(0.05),
  );
  const volume = 8 * h.x * h.y * h.z;
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setDensity(spec.mass / volume).setFriction(0.3).setRestitution(0.1),
    body,
  );

  const controller = world.createVehicleController(body);
  // Chassis space: +y up, +z forward. (Rapier names this setter `setIndexForwardAxis`.)
  controller.indexUpAxis = 1;
  controller.setIndexForwardAxis = 2;

  wheelMountPoints(spec).forEach((corner, i) => {
    controller.addWheel(corner, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, spec.suspensionRestLength, spec.wheelRadius);
    controller.setWheelSuspensionStiffness(i, spec.suspensionStiffness);
    controller.setWheelSuspensionCompression(i, spec.suspensionDamping);
    controller.setWheelSuspensionRelaxation(i, spec.suspensionDamping * 1.2);
    controller.setWheelMaxSuspensionTravel(i, spec.suspensionRestLength);
    controller.setWheelFrictionSlip(i, i < 2 ? spec.frontGrip : spec.rearGrip);
  });

  return { spec, body, controller };
}

/**
 * Where each wheel's suspension attaches, in chassis space (+y up, +z forward):
 * front-left, front-right, rear-left, rear-right. Shared with the renderer so visuals match physics.
 */
export function wheelMountPoints(spec: VehicleSpec): readonly Vec3[] {
  const { halfExtents: h } = spec;
  const y = -h.y * 0.6;
  const z = h.z * 0.72;
  const x = h.x * 0.95;
  return [
    { x: -x, y, z },
    { x, y, z },
    { x: -x, y, z: -z },
    { x, y, z: -z },
  ];
}

/** Signed forward speed along the chassis's own forward axis. */
function forwardSpeed(vehicle: VehicleBody): number {
  return dot(vehicle.body.linvel(), rotate(vehicle.body.rotation(), FORWARD));
}

function engineForce(spec: VehicleSpec, input: PlayerInput, speed: number): number {
  if (input.throttle > 0) {
    // Taper to zero at top speed so the car settles there instead of overshooting.
    const headroom = clamp(1 - speed / spec.topSpeed, 0, 1);
    return input.throttle * spec.engineForce * headroom ** ENGINE_TAPER;
  }
  if (input.brake > 0 && speed < 0.5) {
    const headroom = clamp(1 + speed / spec.reverseTopSpeed, 0, 1);
    return -input.brake * spec.engineForce * 0.6 * Math.sqrt(headroom);
  }
  return 0;
}

function brakeForce(spec: VehicleSpec, input: PlayerInput, speed: number): number {
  if (input.brake > 0 && speed >= 0.5) return input.brake * spec.brakeForce;
  if (input.throttle > 0 && speed < -0.5) return input.throttle * spec.brakeForce;
  if (input.throttle === 0 && input.brake === 0) return ROLLING_RESISTANCE;
  return 0;
}

/**
 * Apply one tick of driver input to the vehicle's wheels (the arcade layer on top of Rapier's
 * raycast vehicle). Returns the new smoothed steering value, which the caller keeps in state.
 */
export function driveVehicle(vehicle: VehicleBody, input: PlayerInput, steer: number, dt: number): number {
  const { spec, controller } = vehicle;
  const speed = forwardSpeed(vehicle);

  const nextSteer = approach(steer, input.steer, (spec.steerRate / spec.maxSteer) * dt);
  const speedFactor = 1 - (1 - spec.highSpeedSteer) * clamp(Math.abs(speed) / spec.topSpeed, 0, 1);
  // Player "right" (+1) turns toward -x when facing +z, i.e. a negative wheel angle.
  const wheelAngle = -nextSteer * spec.maxSteer * speedFactor;
  FRONT.forEach((i) => controller.setWheelSteering(i, wheelAngle));

  const drive = engineForce(spec, input, speed);
  const brake = brakeForce(spec, input, speed);
  REAR.forEach((i) => {
    controller.setWheelEngineForce(i, input.handbrake ? 0 : drive);
    controller.setWheelBrake(i, input.handbrake ? spec.handbrakeForce : brake);
    controller.setWheelSideFrictionStiffness(i, input.handbrake ? spec.handbrakeRearGrip : 1);
  });
  FRONT.forEach((i) => controller.setWheelBrake(i, brake));

  controller.updateVehicle(dt);
  return nextSteer;
}

export function readVehicle(vehicle: VehicleBody, steer: number): VehicleState {
  const { body, controller } = vehicle;
  const t = body.translation();
  const r = body.rotation();
  const velocity = body.linvel();
  const speed = dot(velocity, rotate(r, FORWARD));
  const sideSpeed = Math.abs(dot(velocity, rotate(r, RIGHT)));
  const wheels = [0, 1, 2, 3].map(
    (i): WheelState => ({
      suspensionLength: controller.wheelSuspensionLength(i) ?? vehicle.spec.suspensionRestLength,
      spin: controller.wheelRotation(i) ?? 0,
      steering: controller.wheelSteering(i) ?? 0,
      inContact: controller.wheelIsInContact(i),
    }),
  );
  return {
    position: { x: t.x, y: t.y, z: t.z },
    rotation: { x: r.x, y: r.y, z: r.z, w: r.w },
    speed,
    steer,
    drifting: Math.sqrt(speed * speed + sideSpeed * sideSpeed) > DRIFT_MIN_SPEED && sideSpeed > DRIFT_MIN_SIDE_SPEED,
    wheels,
  };
}
