import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  // CI runs Chromium. `E2E_BROWSERS=chromium,webkit,firefox` adds the other engines locally
  // (each must be installed: `pnpm exec playwright install webkit firefox`).
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // CI runners have no GPU: force software WebGL so three.js can create a context.
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      },
    },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        // On a GPU-less runner Firefox may blocklist Mesa's software GL: force WebGL on (CI also runs it headed, under xvfb).
        launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false } },
      },
    },
  ].filter((project) => (process.env.E2E_BROWSERS ?? 'chromium').split(',').includes(project.name)),
  // Against a deployed URL (E2E_BASE_URL) there is no local server to start.
  ...(process.env.E2E_BASE_URL
    ? {}
    : { webServer: { command: 'pnpm preview', port: PORT, reuseExistingServer: !process.env.CI } }),
});
