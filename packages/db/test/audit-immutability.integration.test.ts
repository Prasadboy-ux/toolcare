import path from 'node:path';
import { config } from 'dotenv';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

config({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

const PERMISSION_DENIED = '42501';
const RESTRICT_VIOLATION = '23001';

/** Runs a statement and returns the Postgres SQLSTATE code if it fails, or null if it succeeds. */
async function sqlState(
  client: pg.Client,
  text: string,
  values: unknown[] = [],
): Promise<string | null> {
  try {
    await client.query(text, values);
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? 'UNKNOWN';
  }
}

describe('audit_logs immutability (AC-AUD-03, SEC-09)', () => {
  let app: pg.Client;
  let migrator: pg.Client;
  let rowId: string;

  beforeAll(async () => {
    app = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    migrator = new pg.Client({ connectionString: process.env.TEST_MIGRATION_DATABASE_URL });
    await app.connect();
    await migrator.connect();

    const inserted = await app.query<{ id: string }>(
      `INSERT INTO audit_logs (action, entity_type, entity_id, summary)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      ['TEST_EVENT', 'test', 'demo-1', JSON.stringify({ note: 'fixture' })],
    );
    rowId = inserted.rows[0]!.id;
  });

  afterAll(async () => {
    await app.end();
    await migrator.end();
  });

  it('lets the application role INSERT and SELECT', async () => {
    const selected = await app.query('SELECT action FROM audit_logs WHERE id = $1', [rowId]);
    expect(selected.rows[0]).toEqual({ action: 'TEST_EVENT' });
  });

  it('denies UPDATE to the application role at the privilege level', async () => {
    expect(
      await sqlState(app, 'UPDATE audit_logs SET action = $1 WHERE id = $2', ['X', rowId]),
    ).toBe(PERMISSION_DENIED);
  });

  it('denies DELETE to the application role at the privilege level', async () => {
    expect(await sqlState(app, 'DELETE FROM audit_logs WHERE id = $1', [rowId])).toBe(
      PERMISSION_DENIED,
    );
  });

  it('denies TRUNCATE to the application role', async () => {
    expect(await sqlState(app, 'TRUNCATE audit_logs')).toBe(PERMISSION_DENIED);
  });

  it('rejects UPDATE even for the table owner, through the trigger', async () => {
    expect(
      await sqlState(migrator, 'UPDATE audit_logs SET action = $1 WHERE id = $2', ['X', rowId]),
    ).toBe(RESTRICT_VIOLATION);
  });

  it('rejects DELETE even for the table owner, through the trigger', async () => {
    expect(await sqlState(migrator, 'DELETE FROM audit_logs WHERE id = $1', [rowId])).toBe(
      RESTRICT_VIOLATION,
    );
  });

  it('rejects TRUNCATE even for the table owner, through the trigger', async () => {
    expect(await sqlState(migrator, 'TRUNCATE audit_logs')).toBe(RESTRICT_VIOLATION);
  });

  it('does not let the application role switch the trigger off', async () => {
    expect(
      await sqlState(app, 'ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_reject_mutation'),
    ).toBe(PERMISSION_DENIED);
  });

  it('leaves the row unchanged after all attempts', async () => {
    const row = await app.query('SELECT action FROM audit_logs WHERE id = $1', [rowId]);
    expect(row.rows).toEqual([{ action: 'TEST_EVENT' }]);
  });
});

describe('application role is least-privilege (SEC-08)', () => {
  let app: pg.Client;

  beforeAll(async () => {
    app = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    await app.connect();
  });

  afterAll(async () => {
    await app.end();
  });

  it('cannot run DDL', async () => {
    expect(await sqlState(app, 'CREATE TABLE should_not_exist (id int)')).toBe(PERMISSION_DENIED);
    expect(await sqlState(app, 'DROP TABLE audit_logs')).not.toBeNull();
  });

  it('cannot read the migration history table', async () => {
    expect(await sqlState(app, 'SELECT * FROM _prisma_migrations')).toBe(PERMISSION_DENIED);
  });
});
