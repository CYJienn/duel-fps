import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/setup.ts',
  timeout: 60_000,
  fullyParallel: true,
  // Each test runs two 3D browsers. More than two tests at once overloaded a 16 GB laptop.
  workers: 2,
  reporter: [['list']],
  use: {
    // The Chrome already on this computer, in its normal engine. Nothing extra is downloaded.
    channel: 'chrome',
    viewport: { width: 960, height: 540 },
    screenshot: 'only-on-failure',
  },
  // With DUEL_URL set, the tests use the deployed site instead of a local server.
  webServer: process.env.DUEL_URL ? undefined : {
    command: 'npx vite build && npx vite preview --port 4173 --strictPort',
    port: 4173,
    reuseExistingServer: false,
    // Building takes a few seconds, but minutes on a laptop that has just started.
    timeout: 180_000,
  },
});
