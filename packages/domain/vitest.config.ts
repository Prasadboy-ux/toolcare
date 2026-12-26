import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/index.ts'],
      // Domain logic target from TEST_PLAN.md section 2: 95% line and branch.
      thresholds: { lines: 95, branches: 95, functions: 95, statements: 95 },
    },
  },
});
