import { describe, expect, it } from 'vitest';
import { nightClockLabel } from '../../src/ui/night-clock';

describe('night clock label', () => {
  it('reads 19:00 at dusk, 06:00 at dawn and wraps past midnight', () => {
    expect(nightClockLabel(0)).toBe('19:00');
    expect(nightClockLabel(1)).toBe('06:00');
    expect(nightClockLabel(5 / 11)).toBe('00:00');
  });

  it('clamps progress outside the Night', () => {
    expect(nightClockLabel(-1)).toBe('19:00');
    expect(nightClockLabel(2)).toBe('06:00');
  });
});
