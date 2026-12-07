import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Vercel compiles api/broadcast.ts file by file and Node runs it as an ES module, which needs the
 * file extension on every relative import (Vite and Vitest would resolve them without one, so
 * nothing else catches this). Every module the function loads at runtime is listed here.
 */
const FUNCTION_MODULES = [
  'api/broadcast.ts', 'api/speech.ts', 'src/broadcast/handler.ts', 'src/broadcast/fallback.ts', 'src/broadcast/lines.ts',
  'src/broadcast/request.ts', 'src/broadcast/errors.ts', 'src/broadcast/signing.ts', 'src/broadcast/speech.ts', 'src/broadcast/voices.ts',
];

describe('the Broadcast function at runtime', () => {
  it.each(FUNCTION_MODULES)('%s imports relative modules with their .js extension', (file) => {
    const source = readFileSync(file, 'utf8');
    // Type-only imports are erased, so only value imports matter.
    const imports = [...source.matchAll(/^import (?!type )[^;]*from '(\.[^']+)';/gm)].map((m) => m[1]!);
    expect(imports.filter((path) => !path.endsWith('.js'))).toEqual([]);
  });

  it('loads only modules on that list (nothing from the simulation or the browser)', () => {
    for (const file of FUNCTION_MODULES) {
      const source = readFileSync(file, 'utf8');
      const imports = [...source.matchAll(/^import (?!type )[^;]*from '(\.[^']+)';/gm)].map((m) => m[1]!);
      for (const path of imports) expect(path).toMatch(/(broadcast\/)?(handler|fallback|lines|request|errors|setting|signing|speech|voices)\.js$/);
    }
  });
});
