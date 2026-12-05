/**
 * Prints the hatchback's handling numbers on an open road, for tuning VEHICLE_SPECS by feel.
 * Run: pnpm handling
 */
import { createSimulation, initSimulation, newSave, NEUTRAL_INPUT, openGroundLayout, TICK_RATE, type PlayerInput, type Snapshot } from '../src/sim';

await initSimulation();

const open = { layout: openGroundLayout(3000), spawn: { position: { x: 0, z: 0 }, heading: 0 } };
const created: ReturnType<typeof createSimulation>[] = [];
const sim = () => {
  const s = createSimulation({ seed: 1, save: newSave(), ...open });
  created.push(s);
  return s;
};
const hold = (s: ReturnType<typeof sim>, input: PlayerInput, seconds: number): Snapshot[] =>
  Array.from({ length: Math.round(seconds * TICK_RATE) }, () => (s.tick(input), s.snapshot()));
const heading = (s: Snapshot) => {
  const { x, y, z, w } = s.vehicle.rotation;
  return Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x));
};
const deg = (a: number, b: number) => (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180) / Math.PI;
const T = { ...NEUTRAL_INPUT, throttle: 1 };

const a = sim();
hold(a, NEUTRAL_INPUT, 1);
const accel = hold(a, T, 12);
for (const t of [2, 4, 6, 8, 12]) console.log(`speed @${t}s: ${accel[t * TICK_RATE - 1]!.vehicle.speed.toFixed(1)} m/s`);

const b = sim();
hold(b, NEUTRAL_INPUT, 1);
const fast = hold(b, T, 4).at(-1)!;
const braking = hold(b, { ...NEUTRAL_INPUT, brake: 1 }, 4);
const stopIdx = braking.findIndex((s) => Math.abs(s.vehicle.speed) < 0.5);
console.log(`brake from ${fast.vehicle.speed.toFixed(1)}: stopped after ${(stopIdx / TICK_RATE).toFixed(2)}s, ${Math.hypot(braking[stopIdx]!.vehicle.position.x - fast.vehicle.position.x, braking[stopIdx]!.vehicle.position.z - fast.vehicle.position.z).toFixed(1)} m`);

for (const handbrake of [false, true]) {
  const c = sim();
  hold(c, NEUTRAL_INPUT, 1);
  const entry = hold(c, T, 3).at(-1)!;
  const turn = hold(c, { ...T, steer: 1, handbrake }, 0.8);
  const maxSide = Math.max(...turn.map((s) => s.vehicle.drifting ? 1 : 0));
  console.log(`${handbrake ? 'handbrake' : 'grip     '} turn from ${entry.vehicle.speed.toFixed(1)}: yaw ${deg(heading(entry), heading(turn.at(-1)!)).toFixed(0)}°, drifting=${maxSide === 1}, exit speed ${turn.at(-1)!.vehicle.speed.toFixed(1)}, roll-y ${turn.at(-1)!.vehicle.position.y.toFixed(2)}`);
}

created.forEach((s) => s.dispose());
