import { Color, Texture } from 'three';
import { describe, expect, test } from 'vitest';
import { panelShare, tintedPaint } from '../../src/render/paint-tint';

describe('panelShare', () => {
  test('white and light grey paint is body panel', () => {
    expect(panelShare(0.85, 0.85, 0.85)).toBeCloseTo(1, 5);
    expect(panelShare(0.5, 0.5, 0.52)).toBeCloseTo(1, 5);
  });

  test('black trim, dark glass and tyres keep their texture', () => {
    expect(panelShare(0.03, 0.03, 0.03)).toBe(0);
    expect(panelShare(0.08, 0.1, 0.11)).toBe(0);
  });

  test('in the glasshouse, light grey glass keeps its texture but bright white pillars are paint', () => {
    // Glass and shaded paint in the hatchback's texture: 0xa9b8b5 and 0xabadac in sRGB, about 0.4 linear.
    expect(panelShare(0.4, 0.4, 0.41, 1)).toBe(0);
    expect(panelShare(0.4, 0.4, 0.41, 0)).toBeGreaterThan(0.5);
    expect(panelShare(0.85, 0.85, 0.85, 1)).toBeCloseTo(1, 5);
  });

  test('red tail lamps and amber indicators keep their texture', () => {
    expect(panelShare(0.6, 0.05, 0.04)).toBe(0);
    expect(panelShare(0.8, 0.35, 0.02)).toBe(0);
  });
});

describe('tintedPaint', () => {
  test('reads the paint it is given, so a respray shows without a new material', () => {
    const paint = new Color('#ffffff');
    const material = tintedPaint(new Texture(), paint, { roughness: 0.3, metalness: 0.3 });
    const shader = { uniforms: {} as Record<string, { value: unknown }>, fragmentShader: '#include <common>\n#include <map_fragment>', vertexShader: '#include <common>\n#include <begin_vertex>' };
    material.onBeforeCompile(shader as never, undefined as never);
    paint.set('#ff0000');
    expect(shader.uniforms['uPaint']?.value).toBe(paint);
    expect(shader.fragmentShader).toContain('uniform vec3 uPaint;');
    expect(shader.fragmentShader).toContain('mix( uPaint, LIVERY, vLivery )');
    expect(shader.vertexShader).toContain('vGlazing = glazing;');
    expect(shader.vertexShader).toContain('vLivery = livery;');
    expect(shader.fragmentShader).toContain('const vec3 LIVERY');
  });

  test('every car shares one compiled program', () => {
    const a = tintedPaint(new Texture(), new Color(), { roughness: 0.3, metalness: 0.3 });
    const b = tintedPaint(new Texture(), new Color(), { roughness: 0.3, metalness: 0.3 });
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
  });
});
