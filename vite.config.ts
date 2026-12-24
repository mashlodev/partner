import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { basePath } from './src/core/basePath.ts';

export default defineConfig({
  // GITHUB_REPOSITORY is set by Actions. BASE_PATH is for a custom domain ("/").
  base: basePath(process.env.GITHUB_REPOSITORY, process.env.BASE_PATH),
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'supabase/functions/**/*.test.ts', 'scripts/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts'],
      exclude: ['src/core/**/*.{test,perf}.ts', 'src/core/sample/**'],
      thresholds: { lines: 95, functions: 95, branches: 95, statements: 95 },
    },
  },
});
