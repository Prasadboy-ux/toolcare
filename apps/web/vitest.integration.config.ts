import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  test: {
    include: ['src/**/*.integration.test.ts'],
    environment: 'node',
    pool: 'forks',
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    globalSetup: ['../../packages/db/test/global-setup.ts'],
    setupFiles: ['src/test/integration-setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/server/**/*.ts', 'src/lib/**/*.ts', 'src/i18n/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/server/db.ts'],
    },
  },
});
