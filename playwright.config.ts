import { defineConfig, devices } from '@playwright/test';

import { APP_URL } from './e2e/env';

// Browser tests: the production build on its own database, driven through Chromium.
// `pnpm test:e2e` builds first. See the README, "Browser tests".
export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.results',
  // Each test makes its own project, so files can run side by side.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'e2e/.report' }]] : 'list',
  use: {
    baseURL: APP_URL,
    trace: 'retain-on-failure',
    viewport: { width: 1920, height: 1080 },
  },
  webServer: {
    // Wipes and migrates the browser-test database, then serves dist/.
    command: 'pnpm exec tsx e2e/server.mts',
    url: `${APP_URL}/login`,
    reuseExistingServer: false,
    stdout: 'pipe',
  },
  projects: [
    // Runs first: the first-run setup page, then the accounts every other test signs in with.
    { name: 'setup', testMatch: /accounts\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 }, channel: 'chromium-headless-shell' },
      dependencies: ['setup'],
    },
  ],
});
