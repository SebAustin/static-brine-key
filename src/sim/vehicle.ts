import type { PlayerInput } from './input';
import { approach, clamp, dot, rotate, yawQuat, type Quat, type Vec3 } from './math';
import { RAPIER } from './physics';
import type { Spawn } from './layout';
import type { VehicleColour, VehicleSpec, VehicleType } from './vehicle-spec';

export interface WheelState {
  /** Current suspension length, for drawing the wheel at the right height. */
  readonly suspensionLength: number;
  /** Wheel spin angle, radians. */
  readonly spin: number;
  /** Steering angle, radians (positive turns toward +x when facing +z). */
  readonly steering: number;
  readonly inContact: boolean;
}

/** Whose vehicle it is: the Protagonist's own car, a civilian's, or a police cruiser. */
export type VehicleOwner = 'protagonist' | 'civilian' | 'police';

/** Who is at the wheel right now. */
export type VehicleDriver = 'protagonist' | 'traffic' | 'police' | null;

/** The fixed facts about a vehicle, as a Witness would describe it. */
export interface VehicleIdentity {
  readonly id: number;
  readonly type: VehicleType;
  readonly colour: VehicleColour;
  readonly owner: VehicleOwner;
}

/** What the rest of the game may know about a vehicle after a tick. */
export interface VehicleState extends VehicleIdentity {
  /** Who is driving it, if anyone. */
  readonly driver: VehicleDriver;
  /** True once the Protagonist has taken this (civilian) vehicle this Night. */
  readonly taken: boolean;
  /** Tick it appeared: it drops onto its suspension, which is not a crash. */
  readonly spawnedAt: number;
  /** 0 (pristine) to 1 (wrecked). */
  readonly damage: number;
  /** A wrecked vehicle's engine no longer drives it. */
  readonly stalled: boolean;
  readonly velocity: Vec3;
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
  readonly id: number;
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

export function createVehicleBody(world: RAPIER.World, id: number, spec: VehicleSpec, spawn: Spawn): VehicleBody {
  const { halfExtents: h } = spec;
  const rideHeight = spec.wheelRadius + spec.suspensionRestLength + h.y;
  const q = yawQuat(spawn.heading);
  // Arcade stability: mass is set explicitly with the centre of mass at the floor of the chassis,
  // so light, tall vehicles (the scooter) don't wheelie or roll under hard acceleration.
  const inertia = {
    x: (spec.mass / 12) * (4 * h.y * h.y + 4 * h.z * h.z),
    y: (spec.mass / 12) * (4 * h.x * h.x + 4 * h.z * h.z),
    z: (spec.mass / 12) * (4 * h.x * h.x + 4 * h.y * h.y),
  };
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setAdditionalMassProperties(spec.mass, { x: 0, y: -h.y, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 })
      // Spawn slightly above ride height and let it drop: on tick 0 the wheels cannot yet see the ground.
      .setTranslation(spawn.position.x, rideHeight + 0.2, spawn.position.z)
      .setRotation(q)
      .setCcdEnabled(true)
      .setAngularDamping(0.6)
      .setLinearDamping(0.05),
  );
  world.createCollider(RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setDensity(0).setFriction(0.3).setRestitution(0.1), body);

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

  return { id, spec, body, controller };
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

/** Remove a vehicle (e.g. traffic that has driven out of range) and its controller from the world. */
export function removeVehicleBody(world: RAPIER.World, vehicle: VehicleBody): void {
  world.removeVehicleController(vehicle.controller);
  world.removeRigidBody(vehicle.body);
}

/** Signed forward speed along the chassis's own forward axis. */
function forwardSpeed(vehicle: VehicleBody): number {
  return dot(vehicle.body.linvel(), rotate(vehicle.body.rotation(), FORWARD));
}

/** A damaged engine pulls less; a wrecked one not at all. */
const DAMAGED_ENGINE_LOSS = 0.4;
/** Fraction of full braking applied to a stalled vehicle's wheels. */
const STALLED_DRAG = 0.3;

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
export function driveVehicle(
  vehicle: VehicleBody,
  input: PlayerInput,
  steer: number,
  damage: number,
  dt: number,
): number {
  const { spec, controller } = vehicle;
  // Rapier puts a body at rest to sleep, and wheel forces alone do not wake it: a driver's pedals must.
  if ((input.throttle > 0 || input.brake > 0) && vehicle.body.isSleeping()) vehicle.body.wakeUp();
  const speed = forwardSpeed(vehicle);
  const power = damage >= 1 ? 0 : 1 - DAMAGED_ENGINE_LOSS * damage;

  const nextSteer = approach(steer, input.steer, (spec.steerRate / spec.maxSteer) * dt);
  const speedFactor = 1 - (1 - spec.highSpeedSteer) * clamp(Math.abs(speed) / spec.topSpeed, 0, 1);
  // Player "right" (+1) turns toward -x when facing +z, i.e. a negative wheel angle.
  const wheelAngle = -nextSteer * spec.maxSteer * speedFactor;
  FRONT.forEach((i) => controller.setWheelSteering(i, wheelAngle));

  const drive = engineForce(spec, input, speed) * power;
  // A dead engine drags the car to a halt instead of letting it coast forever.
  const brake = power === 0 ? Math.max(brakeForce(spec, input, speed), spec.brakeForce * STALLED_DRAG) : brakeForce(spec, input, speed);
  REAR.forEach((i) => {
    controller.setWheelEngineForce(i, input.handbrake ? 0 : drive);
    controller.setWheelBrake(i, input.handbrake ? spec.handbrakeForce : brake);
    controller.setWheelSideFrictionStiffness(i, input.handbrake ? spec.handbrakeRearGrip : 1);
  });
  FRONT.forEach((i) => controller.setWheelBrake(i, brake));

  controller.updateVehicle(dt);
  return nextSteer;
}

/** A vehicle nobody is driving: wheels straight, parking brake on. */
export function parkVehicle(vehicle: VehicleBody, steer: number, dt: number): number {
  const { spec, controller } = vehicle;
  // A parked car at rest is asleep in Rapier and costs nothing; it wakes when something hits it.
  if (vehicle.body.isSleeping()) return steer;
  const nextSteer = approach(steer, 0, (spec.steerRate / spec.maxSteer) * dt);
  FRONT.forEach((i) => controller.setWheelSteering(i, -nextSteer * spec.maxSteer));
  [...FRONT, ...REAR].forEach((i) => {
    controller.setWheelEngineForce(i, 0);
    controller.setWheelBrake(i, spec.handbrakeForce);
    controller.setWheelSideFrictionStiffness(i, 1);
  });
  controller.updateVehicle(dt);
  return nextSteer;
}

/** Gameplay facts carried between ticks for one vehicle (physics holds the rest). */
export interface VehicleRecord extends VehicleIdentity {
  readonly driver: VehicleDriver;
  readonly taken: boolean;
  readonly spawnedAt: number;
  readonly damage: number;
  readonly steer: number;
}

export function readVehicle(vehicle: VehicleBody, record: VehicleRecord): VehicleState {
  const { steer } = record;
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
    id: record.id,
    type: record.type,
    colour: record.colour,
    owner: record.owner,
    driver: record.driver,
    taken: record.taken,
    spawnedAt: record.spawnedAt,
    damage: record.damage,
    stalled: record.damage >= 1,
    velocity: { x: velocity.x, y: velocity.y, z: velocity.z },
    position: { x: t.x, y: t.y, z: t.z },
    rotation: { x: r.x, y: r.y, z: r.z, w: r.w },
    speed,
    steer,
    drifting: Math.sqrt(speed * speed + sideSpeed * sideSpeed) > DRIFT_MIN_SPEED && sideSpeed > DRIFT_MIN_SIDE_SPEED,
    wheels,
  };
}

/** Velocity changes smaller than this per tick are ordinary driving, not impacts. */
const IMPACT_THRESHOLD = 2.5;
const DAMAGE_PER_METRE_PER_SECOND = 0.03;

/** Damage after a tick in which velocity changed from `before` to `after`. Deterministic: no event queue. */
export function accumulateDamage(damage: number, before: Vec3, after: Vec3, spec: VehicleSpec): number {
  const dx = after.x - before.x;
  const dy = after.y - before.y;
  const dz = after.z - before.z;
  const impact = Math.sqrt(dx * dx + dy * dy + dz * dz) - IMPACT_THRESHOLD;
  if (impact <= 0) return damage;
  return Math.min(1, damage + (impact * DAMAGE_PER_METRE_PER_SECOND) / spec.durability);
}
