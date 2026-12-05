import { describe, expect, it } from 'vitest';
import { chaseTarget, dampFactor } from '../../src/render/chase-camera';

const atOrigin = { position: { x: 0, y: 0.8, z: 0 }, heading: 0 };

describe('chase camera', () => {
  it('sits behind and above the car, looking past it', () => {
    const target = chaseTarget({ ...atOrigin, speed: 0, topSpeed: 40 });
    expect(target.eye.z).toBeLessThan(0);
    expect(target.eye.y).toBeGreaterThan(atOrigin.position.y);
    expect(target.lookAt.z).toBeGreaterThan(0);
  });

  it('looks further ahead and widens its view as speed rises', () => {
    const slow = chaseTarget({ ...atOrigin, speed: 5, topSpeed: 40 });
    const fast = chaseTarget({ ...atOrigin, speed: 40, topSpeed: 40 });
    expect(fast.lookAt.z).toBeGreaterThan(slow.lookAt.z);
    expect(fast.fov).toBeGreaterThan(slow.fov);
  });

  it('follows the car heading', () => {
    const facingX = chaseTarget({ position: { x: 0, y: 0.8, z: 0 }, heading: Math.PI / 2, speed: 10, topSpeed: 40 });
    expect(facingX.eye.x).toBeLessThan(0);
    expect(facingX.lookAt.x).toBeGreaterThan(0);
  });

  it('does not swing the view forward when reversing', () => {
    const reversing = chaseTarget({ ...atOrigin, speed: -8, topSpeed: 40 });
    const parked = chaseTarget({ ...atOrigin, speed: 0, topSpeed: 40 });
    expect(reversing.lookAt.z).toBeCloseTo(parked.lookAt.z, 5);
  });

  it('can frame a closer shot, for a figure on foot', () => {
    const car = chaseTarget({ ...atOrigin, speed: 0, topSpeed: 40 });
    const onFoot = chaseTarget({ ...atOrigin, speed: 0, topSpeed: 40, distance: 4, height: 1.8 });
    expect(onFoot.eye.z).toBeGreaterThan(car.eye.z);
    expect(onFoot.eye.y).toBeLessThan(car.eye.y);
  });

  it('smooths the same amount per second at any frame rate', () => {
    const oneBigStep = dampFactor(8, 1 / 30);
    const twoSmallSteps = 1 - (1 - dampFactor(8, 1 / 60)) ** 2;
    expect(oneBigStep).toBeCloseTo(twoSmallSteps, 10);
  });
});
