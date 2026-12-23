import { defineConfig, devices } from '@playwright/test';

// Uses the Chrome already on this machine and the dev server, so no build and no browser download.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  use: { baseURL: process.env.BASE_URL ?? 'http://localhost:5180', channel: 'chrome', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' }, grep: /@phone/ },
  ],
  webServer: { command: 'npm run dev -- --open false', url: 'http://localhost:5180', reuseExistingServer: true },
});
