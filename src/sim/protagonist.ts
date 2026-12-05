import type { PlayerInput } from './input';
import type { Vec3 } from './math';
import { RAPIER } from './physics';

/** What Rosa is wearing: the clothes a Witness describes. The wardrobe (ticket 08) changes it. */
export const OUTFITS = ['pink-jacket', 'denim-jacket', 'black-hoodie', 'yellow-raincoat'] as const;
export type Outfit = (typeof OUTFITS)[number];

/** Where the Protagonist is, how she is getting about, and what she is wearing. */
export type ProtagonistState =
  | {
      readonly mode: 'driving';
      readonly vehicleId: number;
      readonly position: Vec3;
      readonly heading: number;
      readonly outfit: Outfit;
    }
  | {
      readonly mode: 'on-foot';
      readonly position: Vec3;
      readonly heading: number;
      readonly verticalSpeed: number;
      /** How fast she covered ground last tick (m/s): police can only box her in when she is nearly still. */
      readonly groundSpeed: number;
      readonly outfit: Outfit;
    };

/** The mutable physics handles for the Protagonist on foot. Exists only while she is out of a vehicle. */
export interface FootBody {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly controller: RAPIER.KinematicCharacterController;
}

const RADIUS = 0.35;
const HALF_HEIGHT = 0.55;
/** Height of the capsule's centre above the ground. */
export const FOOT_CENTRE_HEIGHT = RADIUS + HALF_HEIGHT;

const WALK_SPEED = 4.5;
const SPRINT_SPEED = 7.5;
const BACKWARD_SPEED = 2;
const TURN_RATE = 3.2;
const GRAVITY = 9.81;

/** The capsule shape, also used to check a spot is free before she steps out of a vehicle. */
export function footShape(): RAPIER.Capsule {
  return new RAPIER.Capsule(HALF_HEIGHT, RADIUS);
}

export function createFootBody(world: RAPIER.World, position: Vec3): FootBody {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(position.x, position.y, position.z),
  );
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(HALF_HEIGHT, RADIUS), body);
  const controller = world.createCharacterController(0.02);
  controller.setUp({ x: 0, y: 1, z: 0 });
  controller.enableAutostep(0.35, 0.2, false);
  controller.enableSnapToGround(0.3);
  controller.setMaxSlopeClimbAngle(0.8);
  // She can lean on a parked car but cannot shove it.
  controller.setApplyImpulsesToDynamicBodies(false);
  return { body, collider, controller };
}

export function removeFootBody(world: RAPIER.World, foot: FootBody): void {
  world.removeCharacterController(foot.controller);
  world.removeRigidBody(foot.body);
}

/**
 * One tick of walking with "tank" controls: steer turns her, throttle walks forward (handbrake
 * sprints), brake steps back. Steer +1 turns right, lowering the heading, as in a vehicle.
 * Moves the kinematic body for the coming physics step and returns her new heading and fall speed.
 */
export function walk(
  foot: FootBody,
  input: PlayerInput,
  heading: number,
  verticalSpeed: number,
  dt: number,
): { heading: number; verticalSpeed: number } {
  const nextHeading = heading - input.steer * TURN_RATE * dt;
  const forward = input.throttle * (input.handbrake ? SPRINT_SPEED : WALK_SPEED) - input.brake * BACKWARD_SPEED;
  const falling = verticalSpeed - GRAVITY * dt;
  const desired = {
    x: Math.sin(nextHeading) * forward * dt,
    y: falling * dt,
    z: Math.cos(nextHeading) * forward * dt,
  };
  foot.controller.computeColliderMovement(foot.collider, desired);
  const moved = foot.controller.computedMovement();
  const at = foot.body.translation();
  foot.body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y + moved.y, z: at.z + moved.z });
  return { heading: nextHeading, verticalSpeed: foot.controller.computedGrounded() ? 0 : falling };
}

export function footPosition(foot: FootBody): Vec3 {
  const t = foot.body.translation();
  return { x: t.x, y: t.y, z: t.z };
}
