import { defineConfig, devices } from '@playwright/test';
import { basePath } from './src/core/basePath.ts';

const url = `http://localhost:4175${basePath(process.env.GITHUB_REPOSITORY, process.env.BASE_PATH)}`;

/**
 * Tests the app on the staging project, with its real clock and network. Put that project's address
 * and publishable key in .env.staging.local first. Each run leaves three made-up partners behind.
 */
export default defineConfig({
  testDir: 'e2e-staging',
  fullyParallel: true,
  reporter: 'list',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: { ...devices['Desktop Chrome'], baseURL: url, actionTimeout: 10_000 },
  webServer: {
    command: 'npm run preview -- --port 4175 --strictPort --outDir dist-staging',
    url,
    reuseExistingServer: false,
  },
});
