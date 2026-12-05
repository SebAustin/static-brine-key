import { describe, expect, it } from 'vitest';
import { interactionPrompt } from '../../src/ui/prompt';

const van = { id: 3, type: 'van', colour: 'white' } as const;

describe('interaction prompt', () => {
  it('names the vehicle she would take', () => {
    expect(interactionPrompt({ kind: 'take', vehicleId: 3 }, [van])).toBe('E · Take the white van');
  });

  it('offers to get back into a vehicle she already has', () => {
    expect(interactionPrompt({ kind: 'enter', vehicleId: 3 }, [van])).toBe('E · Get in');
  });

  it('shows nothing when there is nothing to do', () => {
    expect(interactionPrompt(null, [van])).toBe('');
    expect(interactionPrompt({ kind: 'take', vehicleId: 99 }, [van])).toBe('');
  });
});
