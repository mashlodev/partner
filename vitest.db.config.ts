import { defineConfig } from 'vitest/config';

// Needs the local database: npx supabase start
export default defineConfig({
  test: {
    environment: 'node',
    include: ['supabase/tests/**/*.test.ts'],
    globalSetup: ['supabase/tests/setup.ts'],
    testTimeout: 60_000,
    maxWorkers: 4,
  },
});
