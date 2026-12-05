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
  /** How well it shrugs off crashes: damage taken is divided by this. */
  readonly durability: number;
}

const HATCHBACK: VehicleSpec = {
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
  durability: 1,
};

/** Four vehicles that each make a chase feel different. */
export const VEHICLE_SPECS = {
  /** Rosa's own car: nimble all-rounder. */
  hatchback: HATCHBACK,
  /** Fast and twitchy: wins on the Causeway, a handful in the Marina lanes. */
  muscle: {
    ...HATCHBACK,
    mass: 1500,
    halfExtents: { x: 1.0, y: 0.42, z: 2.35 },
    wheelRadius: 0.38,
    topSpeed: 52,
    engineForce: 9800,
    brakeForce: 75,
    maxSteer: 0.5,
    highSpeedSteer: 0.32,
    frontGrip: 2.4,
    rearGrip: 2.0,
    handbrakeRearGrip: 0.2,
    durability: 1.1,
  },
  /** Slow and heavy, hard to stop: useful for shoving through a roadblock. */
  van: {
    ...HATCHBACK,
    mass: 2300,
    halfExtents: { x: 1.05, y: 0.85, z: 2.6 },
    wheelRadius: 0.4,
    suspensionRestLength: 0.32,
    suspensionStiffness: 34,
    topSpeed: 30,
    engineForce: 6200,
    brakeForce: 90,
    maxSteer: 0.5,
    highSpeedSteer: 0.45,
    steerRate: 2.4,
    frontGrip: 2.8,
    rearGrip: 2.7,
    handbrakeRearGrip: 0.45,
    durability: 1.8,
  },
  /** Tiny and agile: slips through the Marina lanes, fragile in a crash. */
  scooter: {
    ...HATCHBACK,
    mass: 260,
    halfExtents: { x: 0.35, y: 0.35, z: 0.95 },
    wheelRadius: 0.3,
    suspensionRestLength: 0.25,
    suspensionStiffness: 26,
    topSpeed: 33,
    reverseTopSpeed: 5,
    engineForce: 1300,
    brakeForce: 14,
    handbrakeForce: 10,
    maxSteer: 0.75,
    highSpeedSteer: 0.5,
    steerRate: 4.2,
    frontGrip: 3.0,
    rearGrip: 2.9,
    handbrakeRearGrip: 0.3,
    durability: 0.6,
  },
  /** Brine Key police: quick, tough, and built to shove. Never parked or offered to take. */
  cruiser: {
    ...HATCHBACK,
    mass: 1700,
    halfExtents: { x: 1.0, y: 0.45, z: 2.4 },
    wheelRadius: 0.38,
    topSpeed: 47,
    engineForce: 10_500,
    brakeForce: 85,
    maxSteer: 0.55,
    highSpeedSteer: 0.4,
    frontGrip: 2.8,
    rearGrip: 2.6,
    handbrakeRearGrip: 0.3,
    durability: 1.8,
  },
} as const satisfies Record<string, VehicleSpec>;

export type VehicleType = keyof typeof VEHICLE_SPECS;
/** The civilian vehicles: what is parked, what traffic drives, what she can take. */
export const VEHICLE_TYPES = ['hatchback', 'muscle', 'van', 'scooter'] as const satisfies readonly VehicleType[];

/**
 * Paint colours by the name a Witness would use in a Report. Rosa's own car is teal;
 * the presentation layer maps names to exact shades.
 */
export const VEHICLE_COLOURS = ['teal', 'pink', 'white', 'black', 'red', 'yellow', 'silver', 'blue'] as const;
export type VehicleColour = (typeof VEHICLE_COLOURS)[number];
