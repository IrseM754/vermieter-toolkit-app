import { defineConfig, devices } from '@playwright/test';

const PORT = 5179;
/** Production build served by `vite preview`, for the offline (service worker) test (T-52b). */
const PREVIEW_PORT = 5180;

/** End-to-end tests (Phase 3+). Run with `npm run e2e`; starts the servers itself. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /offline\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'pwa',
      testMatch: /offline\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${String(PREVIEW_PORT)}` },
    },
  ],
  webServer: [
    {
      command: `npx vite --port ${String(PORT)} --strictPort`,
      url: `http://localhost:${String(PORT)}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --port ${String(PREVIEW_PORT)} --strictPort`,
      url: `http://localhost:${String(PREVIEW_PORT)}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
