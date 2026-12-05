import { TICK_SECONDS } from '../sim';

/** After a stall (tab switch, GC pause) run at most this many ticks in one frame. */
export const MAX_TICKS_PER_FRAME = 5;

export interface ClockStep {
  readonly ticks: number;
  readonly accumulator: number;
  /** 0..1: how far between the previous and current tick to draw, for smooth rendering. */
  readonly alpha: number;
}

/** Pure fixed-timestep bookkeeping: decouples a variable frame rate from the 60 Hz simulation. */
export function advanceClock(accumulator: number, frameSeconds: number): ClockStep {
  const safeFrame = Number.isFinite(frameSeconds) && frameSeconds > 0 ? frameSeconds : 0;
  const total = accumulator + safeFrame;
  const due = Math.floor(total / TICK_SECONDS);
  const ticks = Math.min(due, MAX_TICKS_PER_FRAME);
  const raw = due > MAX_TICKS_PER_FRAME ? total % TICK_SECONDS : total - ticks * TICK_SECONDS;
  // Floating-point subtraction can leave a hair below zero; never hand the renderer a negative blend.
  const remainder = Math.max(0, raw);
  return { ticks, accumulator: remainder, alpha: Math.min(1, remainder / TICK_SECONDS) };
}
