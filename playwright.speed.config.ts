import { defineConfig, devices } from '@playwright/test';
import { basePath } from './src/core/basePath.ts';

const url = `http://localhost:4178${basePath(process.env.GITHUB_REPOSITORY, process.env.BASE_PATH)}`;

/** Measures the production build as a mid-range phone on slow 4G. One page at a time, or they would
 * slow each other down. Run `npm run build` first. */
export default defineConfig({
  testDir: 'e2e-speed',
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  timeout: 60_000,
  use: { ...devices['Moto G4'], viewport: { width: 412, height: 823 }, baseURL: url },
  webServer: {
    command: 'npm run preview -- --port 4178 --strictPort',
    url,
    reuseExistingServer: false,
  },
});
