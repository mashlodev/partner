import { defineConfig, devices } from '@playwright/test';
import { basePath } from './src/core/basePath.ts';

const url = `http://localhost:4173${basePath(process.env.GITHUB_REPOSITORY, process.env.BASE_PATH)}`;
const chrome = devices['Desktop Chrome'];

// Tests the production build, so run `npm run build` first with the same environment.
export default defineConfig({
  testDir: 'e2e',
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
    command: 'npm run preview -- --port 4173 --strictPort',
    url,
    reuseExistingServer: false,
  },
});
