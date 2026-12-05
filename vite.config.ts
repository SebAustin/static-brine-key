import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Simulation tests step real physics on the full island; CI runners with coverage are ~3x slower.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/sim/**'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
