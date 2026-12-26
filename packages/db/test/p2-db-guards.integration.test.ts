import path from 'node:path';
import { config } from 'dotenv';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newUuidV7 } from '@toolcare/domain';

config({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

const PERMISSION_DENIED = '42501';
const RESTRICT_VIOLATION = '23001';
const CHECK_VIOLATION = '23514';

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

describe('P2 database guards and constraints (AC-ADM-03, SEC-08)', () => {
  let app: pg.Client;
  let migrator: pg.Client;
  let superRoleId: string;
  let viewerRoleId: string;
  let firstSuperId: string;

  beforeAll(async () => {
    app = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    migrator = new pg.Client({ connectionString: process.env.TEST_MIGRATION_DATABASE_URL });
    await app.connect();
    await migrator.connect();

    superRoleId = newUuidV7();
    viewerRoleId = newUuidV7();
    firstSuperId = newUuidV7();

    await migrator.query(
      `INSERT INTO roles (id, name, description) VALUES ($1, 'SUPER_ADMIN', 'Super'), ($2, 'VIEWER', 'Viewer')
       ON CONFLICT (name) DO NOTHING`,
      [superRoleId, viewerRoleId],
    );
    const roles = await migrator.query<{ id: string; name: string }>(
      `SELECT id, name FROM roles WHERE name IN ('SUPER_ADMIN', 'VIEWER')`,
    );
    superRoleId = roles.rows.find((r) => r.name === 'SUPER_ADMIN')!.id;
    viewerRoleId = roles.rows.find((r) => r.name === 'VIEWER')!.id;

    await migrator.query(
      `INSERT INTO users (id, username, email, full_name, status, role_id, updated_at)
       VALUES ($1, 'db-guard-super-1', 'db-guard-super-1@example.com', 'Guard Super 1', 'ACTIVE', $2, now())`,
      [firstSuperId, superRoleId],
    );
  });

  afterAll(async () => {
    await app.end();
    await migrator.end();
  });

  it('blocks demoting, suspending, soft-deleting, or deleting the last active SUPER_ADMIN', async () => {
    expect(
      await sqlState(migrator, `UPDATE users SET role_id = $1 WHERE id = $2`, [
        viewerRoleId,
        firstSuperId,
      ]),
    ).toBe(RESTRICT_VIOLATION);

    expect(
      await sqlState(migrator, `UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [
        firstSuperId,
      ]),
    ).toBe(RESTRICT_VIOLATION);

    expect(
      await sqlState(migrator, `UPDATE users SET deleted_at = now() WHERE id = $1`, [firstSuperId]),
    ).toBe(RESTRICT_VIOLATION);

    expect(await sqlState(migrator, `DELETE FROM users WHERE id = $1`, [firstSuperId])).toBe(
      RESTRICT_VIOLATION,
    );
  });

  it('allows demoting one SUPER_ADMIN when a second active SUPER_ADMIN exists', async () => {
    const secondSuperId = newUuidV7();
    await migrator.query(
      `INSERT INTO users (id, username, email, full_name, status, role_id, updated_at)
       VALUES ($1, 'db-guard-super-2', 'db-guard-super-2@example.com', 'Guard Super 2', 'ACTIVE', $2, now())`,
      [secondSuperId, superRoleId],
    );

    expect(
      await sqlState(migrator, `UPDATE users SET role_id = $1 WHERE id = $2`, [
        viewerRoleId,
        secondSuperId,
      ]),
    ).toBeNull();
  });

  it('enforces lowercase username and email CHECK constraints', async () => {
    expect(
      await sqlState(
        migrator,
        `INSERT INTO users (id, username, email, full_name, status, role_id, updated_at)
         VALUES ($1, 'UpperCase', 'lower@example.com', 'Bad User', 'PENDING', $2, now())`,
        [newUuidV7(), viewerRoleId],
      ),
    ).toBe(CHECK_VIOLATION);

    expect(
      await sqlState(
        migrator,
        `INSERT INTO users (id, username, email, full_name, status, role_id, updated_at)
         VALUES ($1, 'validuser', 'Upper@Example.com', 'Bad Email', 'PENDING', $2, now())`,
        [newUuidV7(), viewerRoleId],
      ),
    ).toBe(CHECK_VIOLATION);
  });

  it('enforces company_settings singleton and bounds CHECK constraints', async () => {
    expect(
      await sqlState(
        migrator,
        `INSERT INTO company_settings (id, company_name, updated_at) VALUES (2, 'Second', now())`,
      ),
    ).toBe(CHECK_VIOLATION);

    expect(
      await sqlState(
        migrator,
        `INSERT INTO company_settings (id, company_name, calibration_due_window_days, updated_at)
         VALUES (1, 'Valid Co', 0, now())`,
      ),
    ).toBe(CHECK_VIOLATION);
  });

  it('denies DELETE and RBAC mutation privileges to toolcare_app', async () => {
    expect(await sqlState(app, `DELETE FROM users WHERE id = $1`, [firstSuperId])).toBe(
      PERMISSION_DENIED,
    );
    expect(await sqlState(app, `DELETE FROM sessions`)).toBe(PERMISSION_DENIED);
    expect(await sqlState(app, `DELETE FROM departments`)).toBe(PERMISSION_DENIED);
    expect(await sqlState(app, `DELETE FROM password_histories`)).toBe(PERMISSION_DENIED);
    expect(await sqlState(app, `DELETE FROM login_attempts`)).toBe(PERMISSION_DENIED);
    expect(
      await sqlState(app, `INSERT INTO roles (id, name) VALUES ($1, 'HACK')`, [newUuidV7()]),
    ).toBe(PERMISSION_DENIED);
    expect(
      await sqlState(
        app,
        `INSERT INTO permissions (id, code, description) VALUES ($1, 'x:y', 'bad')`,
        [newUuidV7()],
      ),
    ).toBe(PERMISSION_DENIED);
    expect(await sqlState(app, `DELETE FROM role_permissions`)).toBe(PERMISSION_DENIED);
  });
});
