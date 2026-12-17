import { defineConfig } from 'vitest/config';

// End-to-end tests install and build every demo in examples/, so they are slow
// and need network access on the first run. Run with `npm run test:e2e`.
export default defineConfig({
  test: {
    include: ['test/e2e/**/*.e2e.test.ts'],
    testTimeout: 10 * 60_000,
    hookTimeout: 10 * 60_000,
    fileParallelism: false,
  },
});
