import path from 'node:path';
import nextEnv from '@next/env';
import { defineConfig } from '@playwright/test';

// Load repository-root .env for local E2E runs; CI supplies these variables directly.
const { combinedEnv } = nextEnv.loadEnvConfig(path.resolve(import.meta.dirname, '../..'));

const port = 3100;

/**
 * End-to-end tests run against the production build (`next build` then `next start`) with the
 * three breakpoints from DESIGN_SPECIFICATION section 2: 375 px, 768 px and 1280 px.
 * The /api/v1/health test needs the local PostgreSQL: run via `pnpm db:local with ...`.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'mobile-375',
      use: { browserName: 'chromium', viewport: { width: 375, height: 812 }, hasTouch: true },
    },
    {
      name: 'tablet-768',
      use: { browserName: 'chromium', viewport: { width: 768, height: 1024 } },
    },
    {
      name: 'desktop-1280',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: `pnpm exec next start --hostname 127.0.0.1 --port ${port}`,
    env: {
      ...Object.fromEntries(
        Object.entries(combinedEnv).filter(
          (entry): entry is [string, string] => entry[1] !== undefined,
        ),
      ),
      NODE_ENV: 'test',
      APP_URL: `http://127.0.0.1:${port}`,
    },
    url: `http://127.0.0.1:${port}/403`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
