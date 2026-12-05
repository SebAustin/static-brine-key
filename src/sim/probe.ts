import { TICK_SECONDS } from './constants';
import type { PlayerInput } from './input';

/**
 * A placeholder body driven by player input, so the skeleton has something to move,
 * render and test. Replaced by the arcade vehicle model in ticket 02.
 */
export interface Vec2 {
  readonly x: number;
  readonly z: number;
}

export interface ProbeState {
  readonly position: Vec2;
  /** Radians; 0 faces +z. */
  readonly heading: number;
  /** Metres per second, never negative in the skeleton. */
  readonly speed: number;
}

const ACCELERATION = 12;
const BRAKE_DECELERATION = 24;
const DRAG = 1.5;
const MAX_SPEED = 30;
const TURN_RATE = 2.2;

export function stepProbe(probe: ProbeState, input: PlayerInput): ProbeState {
  const accelerated =
    probe.speed +
    (input.throttle * ACCELERATION - input.brake * BRAKE_DECELERATION - probe.speed * DRAG * 0.1) *
      TICK_SECONDS;
  const speed = Math.min(MAX_SPEED, Math.max(0, accelerated));
  const turnFactor = Math.min(1, speed / 5);
  const heading = probe.heading + input.steer * TURN_RATE * turnFactor * TICK_SECONDS;
  return {
    speed,
    heading,
    position: {
      x: probe.position.x + Math.sin(heading) * speed * TICK_SECONDS,
      z: probe.position.z + Math.cos(heading) * speed * TICK_SECONDS,
    },
  };
}
