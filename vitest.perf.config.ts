import { defineConfig } from 'vitest/config';

// Kept apart from the unit tests so a busy machine can't fail them.
export default defineConfig({
  test: { environment: 'node', include: ['src/**/*.perf.ts'] },
});
