/** Tuning for one vehicle type. Arcade values: chosen for feel, not realism. */
export interface VehicleSpec {
  readonly mass: number;
  /** Half-size of the chassis box in metres (x: width, y: height, z: length). */
  readonly halfExtents: { readonly x: number; readonly y: number; readonly z: number };
  readonly wheelRadius: number;
  readonly suspensionRestLength: number;
  readonly suspensionStiffness: number;
  readonly suspensionDamping: number;
  /** Metres per second. */
  readonly topSpeed: number;
  readonly reverseTopSpeed: number;
  /** Newtons at each driven (rear) wheel at full throttle from a standstill. */
  readonly engineForce: number;
  readonly brakeForce: number;
  readonly handbrakeForce: number;
  /** Maximum front-wheel angle at low speed, radians. */
  readonly maxSteer: number;
  /** Fraction of maxSteer left at top speed, so high-speed steering stays stable. */
  readonly highSpeedSteer: number;
  /** How fast the wheels turn toward the requested angle, radians per second. */
  readonly steerRate: number;
  readonly frontGrip: number;
  readonly rearGrip: number;
  /** Rear side grip multiplier while the handbrake is held: lower means bigger slides. */
  readonly handbrakeRearGrip: number;
}

export const VEHICLE_SPECS = {
  hatchback: {
    mass: 1100,
    halfExtents: { x: 0.9, y: 0.4, z: 2.0 },
    wheelRadius: 0.36,
    suspensionRestLength: 0.3,
    suspensionStiffness: 30,
    suspensionDamping: 4.4,
    topSpeed: 42,
    reverseTopSpeed: 9,
    engineForce: 5200,
    brakeForce: 60,
    handbrakeForce: 40,
    maxSteer: 0.6,
    highSpeedSteer: 0.4,
    steerRate: 3.2,
    frontGrip: 2.6,
    rearGrip: 2.4,
    handbrakeRearGrip: 0.25,
  },
} as const satisfies Record<string, VehicleSpec>;

export type VehicleType = keyof typeof VEHICLE_SPECS;
