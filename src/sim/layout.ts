import type { Vec2, Vec3 } from './math';

/** A solid, axis-aligned-then-yawed box in the world, such as a building or a wall. */
export interface Obstacle {
  readonly centre: Vec3;
  readonly halfExtents: Vec3;
  /** Radians about +y. */
  readonly yaw: number;
}

/** The static shape of the world the simulation is built from. Brine Key replaces the test ground in ticket 03. */
export interface WorldLayout {
  /** The ground is a square from -groundHalfSize to +groundHalfSize on x and z. */
  readonly groundHalfSize: number;
  readonly obstacles: readonly Obstacle[];
}

export interface Spawn {
  readonly position: Vec2;
  /** Radians; 0 faces +z. */
  readonly heading: number;
}

/** A flat proving ground with a ring of blocks to drive around, clear of the spawn area. */
export function testGroundLayout(): WorldLayout {
  const ring = Array.from({ length: 12 }, (_, i): Obstacle => {
    const angle = (i / 12) * Math.PI * 2;
    return {
      centre: { x: Math.sin(angle) * 90, y: 3, z: Math.cos(angle) * 90 },
      halfExtents: { x: 6, y: 3, z: 6 },
      yaw: angle,
    };
  });
  const wall: Obstacle = { centre: { x: 0, y: 1, z: 160 }, halfExtents: { x: 60, y: 1, z: 1 }, yaw: 0 };
  return { groundHalfSize: 250, obstacles: [...ring, wall] };
}
