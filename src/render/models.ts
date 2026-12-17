import type { BufferGeometry, Object3D, Texture } from 'three';
import { VEHICLE_SPECS, type VehicleType } from '../sim';
import type { Look } from './character-rig';
import { codeBuiltPerson, codeBuiltSeated } from './people';
import { vehicleGeometry } from './vehicle-models';

/**
 * Where the island's vehicles and people come from. Everything that draws them asks a ModelSource,
 * so a different source (generated models, say) can replace the code-built one type by type with
 * no change to the cars, crowds or Rosa that use it.
 *
 * Calls are synchronous: cars and people appear mid-frame. A source that loads files is built once
 * they have loaded (await the loader, then pass the source to createWorldView), and answers from
 * what it loaded.
 *
 * People are asked for by Look, the code-built dressing (garment, hair, colours): a source with
 * fixed models picks one per Look (say by lookKey) or tints its own.
 */
export interface ModelSource {
  /** The shared shape of a vehicle type (a police car has its own livery). */
  vehicle(type: VehicleType, police: boolean): VehicleShape;
  /**
   * A new person in `look`, feet at the origin, facing +z. `stride` (radians) offsets their gait,
   * so a crowd doesn't walk in step.
   */
  person(look: Look, stride?: number): Person;
  /** A driver in `look`, sitting, with the top of their head at the origin. */
  seated(look: Look): Figure;
}

/** How a part of a vehicle is finished: which material draws it. */
export type Finish =
  /** Recoloured with the car's paint, and darkened by damage. */
  | 'paint'
  /** Coloured per vertex: bumpers, trim, livery. */
  | 'trim'
  | 'glass'
  /** Head and tail lights, unlit and glowing with the Night. */
  | 'lights';

export interface VehiclePart {
  readonly geometry: BufferGeometry;
  readonly finish: Finish;
  /**
   * A textured part's own pictures. On a 'paint' part, the map's white panels take the car's paint
   * and everything else (trim, glass, lamps) keeps its own colour: see paint-tint.ts.
   */
  readonly map?: Texture;
  readonly normalMap?: Texture;
}

/**
 * A vehicle's body in its physics box's frame (+z forward). Wheels are not part of it: the car
 * places its own at the physics wheel mounts, so they turn, steer and ride the suspension.
 *
 * Its geometry and textures are shared by every car of the type, so a car never disposes them.
 * Parts draw with their finish's material, built round the part's own textures when it has them.
 */
export interface VehicleShape {
  /** Drawn in this order. */
  readonly parts: readonly VehiclePart[];
  /** Height of the roof: a police light bar sits on it. */
  readonly roof: number;
  /** Where the driver's head is: forward (z) and up (y). */
  readonly seat: { readonly z: number; readonly y: number };
}

/** How a person is moving this frame. */
export interface Motion {
  /** Ground speed, metres per second. */
  readonly speed: number;
  /** Seconds since the last frame. */
  readonly seconds: number;
  /** Off the ground: a jump, or a drop off a kerb. */
  readonly airborne?: boolean;
  /** Metres from the camera's subject: far-off people may be drawn more cheaply. */
  readonly distance?: number;
}

/** Something drawn for one person. */
export interface Figure {
  /** Place and turn this. */
  readonly root: Object3D;
  /** Free what this figure alone owns (a skeleton, an animation mixer), once it has left the scene. */
  dispose(): void;
}

/** One person on screen; they animate inside their root. */
export interface Person extends Figure {
  move(motion: Motion): void;
}

let detailShed = false;

/**
 * This machine cannot keep up (the frame watch in scene.ts found it slow): for the rest of the
 * visit, models that cost more than the code-built ones give way to them.
 */
export function shedDetail(): void {
  detailShed = true;
}

/** Whether costly models have been given up on for this visit. */
export function isDetailShed(): boolean {
  return detailShed;
}

/** Brine Key's vehicles and people, built in code (see vehicle-models.ts and character-rig.ts). */
export const codeBuiltModels: ModelSource = {
  vehicle(type, police) {
    const shape = vehicleGeometry(type, VEHICLE_SPECS[type].halfExtents, police);
    return {
      parts: [
        { geometry: shape.paint, finish: 'paint' },
        { geometry: shape.trim, finish: 'trim' },
        { geometry: shape.glass, finish: 'glass' },
        { geometry: shape.lights, finish: 'lights' },
      ],
      roof: shape.roof,
      seat: shape.seat,
    };
  },
  person: codeBuiltPerson,
  seated: codeBuiltSeated,
};
