import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Minimal zero-dependency .env loader for web integration tests.
 * Reads the root `.env` when present without overriding variables already supplied in the environment.
 */
function loadRootEnv(): void {
  const envPath = path.resolve(import.meta.dirname, '../../../../.env');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadRootEnv();

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL must be set for web integration tests.');
}

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
(process.env as Record<string, string>).NODE_ENV = 'test';
process.env.APP_URL ??= 'http://127.0.0.1:3100';
process.env.TRUST_PROXY ??= 'true';
process.env.LOG_LEVEL = 'silent';
