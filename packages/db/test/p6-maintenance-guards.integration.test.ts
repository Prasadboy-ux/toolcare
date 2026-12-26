import path from 'node:path';
import { config } from 'dotenv';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newUuidV7 } from '@toolcare/domain';

config({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

const PERMISSION_DENIED = '42501';
const RESTRICT_VIOLATION = '23001';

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

describe('P6 maintenance_records lock and delete guards (AC-MNT-02)', () => {
  let app: pg.Client;
  let migrator: pg.Client;
  let mntId: string;

  beforeAll(async () => {
    app = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    migrator = new pg.Client({ connectionString: process.env.TEST_MIGRATION_DATABASE_URL });
    await app.connect();
    await migrator.connect();

    const roleId = newUuidV7();
    await migrator.query(
      `INSERT INTO roles (id, name) VALUES ($1, 'TECHNICIAN') ON CONFLICT (name) DO NOTHING`,
      [roleId],
    );
    const r = await migrator.query<{ id: string }>(
      `SELECT id FROM roles WHERE name = 'TECHNICIAN'`,
    );
    const userId = newUuidV7();
    await migrator.query(
      `INSERT INTO users (id, username, email, full_name, status, role_id, updated_at)
       VALUES ($1, $2, $3, 'Mnt Guard User', 'ACTIVE', $4, now())`,
      [userId, `mgu-${userId.slice(-6)}`, `mgu-${userId.slice(-6)}@example.com`, r.rows[0]!.id],
    );

    const deptId = newUuidV7();
    const locId = newUuidV7();
    const catId = newUuidV7();
    const eqId = newUuidV7();
    await migrator.query(
      `INSERT INTO departments (id, code, name, updated_at) VALUES ($1, $2, 'Mnt Dept', now())`,
      [deptId, `MD-${deptId.slice(-6)}`],
    );
    await migrator.query(
      `INSERT INTO locations (id, code, name, updated_at) VALUES ($1, $2, 'Mnt Loc', now())`,
      [locId, `ML-${locId.slice(-6)}`],
    );
    await migrator.query(
      `INSERT INTO equipment_categories (id, code, name, updated_at) VALUES ($1, $2, 'Mnt Cat', now())`,
      [catId, `MC-${catId.slice(-6)}`],
    );
    await migrator.query(
      `INSERT INTO equipment (id, equipment_code, name, category_id, manufacturer, model, serial_number, department_id, location_id, calibration_required, acceptance_criteria, updated_at)
       VALUES ($1, $2, 'Mnt Gauge', $3, 'Acme', 'M1', $4, $5, $6, false, 'N/A', now())`,
      [eqId, `MEQ-${eqId.slice(-6)}`, catId, `MSN-${eqId.slice(-6)}`, deptId, locId],
    );

    mntId = newUuidV7();
    await app.query(
      `INSERT INTO maintenance_records (id, equipment_id, maintenance_type, completion_status, title, description, performed_by_name, started_on, created_by_user_id, updated_at)
       VALUES ($1, $2, 'CORRECTIVE', 'OPEN', 'Repair jaw', 'Fix burr', 'Tech', '2026-12-26', $3, now())`,
      [mntId, eqId, userId],
    );
  });

  afterAll(async () => {
    await app.end();
    await migrator.end();
  });

  it('allows updating OPEN, locks COMPLETED against UPDATE, and blocks DELETE/TRUNCATE', async () => {
    expect(
      await sqlState(app, `UPDATE maintenance_records SET findings = 'Checked' WHERE id = $1`, [
        mntId,
      ]),
    ).toBeNull();

    expect(
      await sqlState(
        app,
        `UPDATE maintenance_records SET completion_status = 'COMPLETED', completed_on = '2026-12-26' WHERE id = $1`,
        [mntId],
      ),
    ).toBeNull();

    // Locked once COMPLETED for both app and owner.
    expect(
      await sqlState(app, `UPDATE maintenance_records SET findings = 'Tamper' WHERE id = $1`, [
        mntId,
      ]),
    ).toBe(RESTRICT_VIOLATION);
    expect(
      await sqlState(migrator, `UPDATE maintenance_records SET findings = 'Tamper' WHERE id = $1`, [
        mntId,
      ]),
    ).toBe(RESTRICT_VIOLATION);

    expect(await sqlState(app, `DELETE FROM maintenance_records WHERE id = $1`, [mntId])).toBe(
      PERMISSION_DENIED,
    );
    expect(await sqlState(migrator, `DELETE FROM maintenance_records WHERE id = $1`, [mntId])).toBe(
      RESTRICT_VIOLATION,
    );
    expect(await sqlState(migrator, `TRUNCATE maintenance_records`)).toBe(RESTRICT_VIOLATION);
  });
});
