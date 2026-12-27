import { defineConfig, devices } from '@playwright/test';
import { basePath } from './src/core/basePath.ts';

// E2E_SERVER=1 tests the app on the local database (npx supabase start) instead of the demo.
const onServer = !!process.env.E2E_SERVER;
const port = onServer ? 4174 : 4173;
const url = `http://localhost:${port}${basePath(process.env.GITHUB_REPOSITORY, process.env.BASE_PATH)}`;
const chrome = devices['Desktop Chrome'];

// Tests the production build, so run `npm run build` first with the same environment.
export default defineConfig({
  testDir: 'e2e',
  ...(onServer && { globalSetup: './supabase/tests/setup.ts' }),
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  // A stuck click fails in seconds instead of using up the whole test's time.
  // The service worker is only on in offline.spec.ts, so every other test loads the build itself.
  use: {
    baseURL: url,
    trace: 'on-first-retry',
    actionTimeout: 5_000,
    serviceWorkers: 'block',
  },
  // One of each layout, plus the narrowest screen and dark mode.
  projects: [
    { name: 'phone', use: { ...chrome, viewport: { width: 390, height: 844 } } },
    { name: 'narrow-320', use: { ...chrome, viewport: { width: 320, height: 640 } } },
    { name: 'tablet-portrait', use: { ...chrome, viewport: { width: 834, height: 1194 } } },
    { name: 'tablet-landscape', use: { ...chrome, viewport: { width: 1194, height: 834 } } },
    { name: 'desktop', use: { ...chrome, viewport: { width: 1440, height: 900 } } },
    {
      name: 'dark',
      use: { ...chrome, viewport: { width: 1440, height: 900 }, colorScheme: 'dark' },
    },
  ],
  webServer: {
    command: `npm run preview -- --port ${port} --strictPort${onServer ? ' --outDir dist-server' : ''}`,
    url,
    reuseExistingServer: false,
  },
});
