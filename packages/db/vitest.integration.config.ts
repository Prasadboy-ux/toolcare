import { defineConfig } from 'vitest/config';

// Integration tests need a running local PostgreSQL (see scripts/local-db.ps1) and the
// TEST_DATABASE_URL / TEST_MIGRATION_DATABASE_URL variables. They only ever touch a *_test database.
export default defineConfig({
  test: {
    include: ['test/**/*.integration.test.ts'],
    environment: 'node',
    globalSetup: ['test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
