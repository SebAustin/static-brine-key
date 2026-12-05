import { describe, expect, it } from 'vitest';
import { heatMeter, moneyLabel } from '../../src/ui/heat-meter';

describe('heat meter', () => {
  it('is empty and silent when cold', () => {
    expect(heatMeter({ value: 0, level: 0, status: 'cold' })).toEqual({ filled: 0, label: '', tone: 'cold' });
  });

  it('fills one chevron per Heat level, so the level reads without colour', () => {
    expect(heatMeter({ value: 41, level: 3, status: 'searching' })).toEqual({ filled: 3, label: 'Searching', tone: 'searching' });
    expect(heatMeter({ value: 100, level: 5, status: 'pursued' })).toEqual({ filled: 5, label: 'Pursuit', tone: 'pursued' });
  });

  it('formats money', () => {
    expect(moneyLabel(1250)).toBe('$1,250');
    expect(moneyLabel(0)).toBe('$0');
  });
});
