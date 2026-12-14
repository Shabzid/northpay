import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup-env.ts'],
    // Integration tests share one Postgres database; run files sequentially.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
