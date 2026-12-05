import type { HeatView } from '../sim';

export interface HeatMeter {
  /** Chevrons to fill, 0 to 5: the Heat level, readable by shape alone. */
  readonly filled: number;
  readonly label: string;
  /** A colour cue on top of the shape: amber while searched for, red when pursued. */
  readonly tone: 'cold' | 'searching' | 'pursued';
}

export function heatMeter(heat: HeatView): HeatMeter {
  if (heat.status === 'cold' || heat.level === 0) return { filled: 0, label: '', tone: 'cold' };
  return { filled: heat.level, label: heat.status === 'pursued' ? 'Pursuit' : 'Searching', tone: heat.status };
}

export function moneyLabel(money: number): string {
  return `$${Math.round(money).toLocaleString('en-US')}`;
}
