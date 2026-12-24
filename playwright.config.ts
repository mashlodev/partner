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
  use: { baseURL: url, trace: 'on-first-retry', actionTimeout: 5_000 },
  projects: [
    { name: 'desktop', use: chrome },
    { name: 'narrow-320', use: { ...chrome, viewport: { width: 320, height: 640 } } },
    { name: 'dark', use: { ...chrome, colorScheme: 'dark' } },
  ],
  webServer: {
    command: `npm run preview -- --port ${port} --strictPort${onServer ? ' --outDir dist-server' : ''}`,
    url,
    reuseExistingServer: false,
  },
});
