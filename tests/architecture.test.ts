import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// ADR-0005: the simulation core must be deterministic and must not depend on
// rendering or the presentation layer. (DOM globals are excluded by tsconfig.sim.json.)
const SIM_DIR = join(import.meta.dirname, '..', 'src', 'sim');

/** Any import, re-export, dynamic import or require whose specifier is three.js or a presentation folder. */
const FORBIDDEN_SPECIFIER =
  /(?:from\s+|import\s*\(\s*|import\s+|require\s*\(\s*)['"](three(?:\/[^'"]*)?|(?:\.\.\/)+(?:render|ui|input|app|audio)(?:\/[^'"]*)?)['"]/;

/** Sources of non-determinism: all randomness must come from the seeded RNG, all time from the tick. */
const NONDETERMINISTIC = /\bMath\.random\b|\bDate\.now\b|\bnew Date\b|\bperformance\b|\bcrypto\.getRandomValues\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : path.endsWith('.ts') ? [path] : [];
  });
}

function offenders(pattern: RegExp): string[] {
  return sourceFiles(SIM_DIR)
    .filter((file) => pattern.test(readFileSync(file, 'utf8')))
    .map((file) => relative(SIM_DIR, file));
}

describe('architecture', () => {
  it('keeps the simulation core free of renderer and presentation imports', () => {
    expect(offenders(FORBIDDEN_SPECIFIER)).toEqual([]);
  });

  it('keeps the simulation core free of unseeded randomness and wall-clock time', () => {
    expect(offenders(NONDETERMINISTIC)).toEqual([]);
  });

  it('detects the forbidden patterns it is meant to catch', () => {
    const forbidden = [
      "import { Mesh } from 'three';",
      "import 'three/addons/x.js';",
      "const t = await import('three');",
      "export { x } from '../render/scene';",
      "import { y } from '../../ui/hud';",
    ];
    forbidden.forEach((line) => expect(FORBIDDEN_SPECIFIER.test(line), line).toBe(true));
    expect(FORBIDDEN_SPECIFIER.test("import { stepProbe } from './probe';")).toBe(false);
    // The core's own device-agnostic input module is allowed; only presentation folders are not.
    expect(FORBIDDEN_SPECIFIER.test("import { sanitizeInput } from './input';")).toBe(false);
    expect(NONDETERMINISTIC.test('const r = Math.random();')).toBe(true);
    expect(NONDETERMINISTIC.test('const t = Date.now();')).toBe(true);
  });
});
