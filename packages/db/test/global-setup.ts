import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { config } from 'dotenv';
import pg from 'pg';

/**
 * Prepares the TEST database for integration tests: wipes the public schema and applies every
 * migration with `prisma migrate deploy`. Refuses to run against anything that is not a local
 * database whose name ends in `_test`.
 */
export default async function globalSetup(): Promise<void> {
  config({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

  const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
  const appUrl = process.env.TEST_DATABASE_URL;
  if (!migrationUrl || !appUrl) {
    throw new Error(
      'TEST_MIGRATION_DATABASE_URL and TEST_DATABASE_URL must be set (see .env.example).',
    );
  }
  assertLocalTestDatabase(migrationUrl);
  assertLocalTestDatabase(appUrl);

  const client = new pg.Client({ connectionString: migrationUrl });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
    await client.query('GRANT USAGE ON SCHEMA public TO toolcare_app');
  } finally {
    await client.end();
  }

  const dbPackageDir = path.resolve(import.meta.dirname, '..');
  const prismaBin = path.join(dbPackageDir, 'node_modules', 'prisma', 'build', 'index.js');
  const result = spawnSync(process.execPath, [prismaBin, 'migrate', 'deploy'], {
    cwd: dbPackageDir,
    env: { ...process.env, MIGRATION_DATABASE_URL: migrationUrl },
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`prisma migrate deploy failed:\n${result.stdout}\n${result.stderr}`);
  }
}

function assertLocalTestDatabase(url: string): void {
  const parsed = new URL(url);
  const database = parsed.pathname.replace(/^\//, '');
  const localHosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
  if (!localHosts.has(parsed.hostname) || !database.endsWith('_test')) {
    throw new Error(
      `Refusing to run integration tests: ${parsed.hostname}/${database} is not a local *_test database.`,
    );
  }
}
