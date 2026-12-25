import { defineConfig, devices } from '@playwright/test';

// Uses the Chrome already on this machine and the dev server, so no build and no browser download.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  use: { baseURL: process.env.BASE_URL ?? 'http://localhost:5180', channel: 'chrome', trace: 'retain-on-failure',
    // Tests answer some requests themselves, which a service worker would hide from them. offline.spec.ts switches it on.
    serviceWorkers: 'block' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' }, grep: /@phone/ },
  ],
  // With BASE_URL the site is already running somewhere.
  webServer: process.env.BASE_URL ? undefined : { command: 'npm run dev -- --open false', url: 'http://localhost:5180', reuseExistingServer: true },
});
