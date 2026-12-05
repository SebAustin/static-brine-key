export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ChaseInput {
  readonly position: Point;
  /** Radians; 0 faces +z. */
  readonly heading: number;
  /** Signed forward speed, m/s. */
  readonly speed: number;
  readonly topSpeed: number;
  /** Framing; defaults suit a car. The camera comes in closer for Rosa on foot. */
  readonly distance?: number;
  readonly height?: number;
}

export interface ChaseTarget {
  readonly eye: Point;
  readonly lookAt: Point;
  readonly fov: number;
}

const DISTANCE = 8.5;
const HEIGHT = 3.4;
const MAX_LOOK_AHEAD = 14;
const BASE_FOV = 62;
const MAX_EXTRA_FOV = 14;

/** Where the chase camera wants to be for a given car pose. Pure: the renderer smooths toward it. */
export function chaseTarget({
  position,
  heading,
  speed,
  topSpeed,
  distance = DISTANCE,
  height = HEIGHT,
}: ChaseInput): ChaseTarget {
  const forward = { x: Math.sin(heading), z: Math.cos(heading) };
  const pace = Math.min(1, Math.max(0, speed) / topSpeed);
  const lookAhead = 2 + pace * MAX_LOOK_AHEAD;
  return {
    eye: { x: position.x - forward.x * distance, y: position.y + height, z: position.z - forward.z * distance },
    lookAt: { x: position.x + forward.x * lookAhead, y: position.y + 0.8, z: position.z + forward.z * lookAhead },
    fov: BASE_FOV + pace * MAX_EXTRA_FOV,
  };
}

/** Exponential smoothing factor for `rate` per second over `dt` seconds, independent of frame rate. */
export function dampFactor(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * Math.max(0, dt));
}
