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

describe('P5 calibration_records append-only and investigations guards', () => {
  let app: pg.Client;
  let migrator: pg.Client;
  let userId: string;
  let eqId: string;
  let calId: string;
  let invId: string;

  beforeAll(async () => {
    app = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    migrator = new pg.Client({ connectionString: process.env.TEST_MIGRATION_DATABASE_URL });
    await app.connect();
    await migrator.connect();

    const roleId = newUuidV7();
    await migrator.query(
      `INSERT INTO roles (id, name) VALUES ($1, 'QA_MANAGER') ON CONFLICT (name) DO NOTHING`,
      [roleId],
    );
    const r = await migrator.query<{ id: string }>(
      `SELECT id FROM roles WHERE name = 'QA_MANAGER'`,
    );
    userId = newUuidV7();
    await migrator.query(
      `INSERT INTO users (id, username, email, full_name, status, role_id, updated_at)
       VALUES ($1, $2, $3, 'Cal Guard User', 'ACTIVE', $4, now())`,
      [userId, `cgu-${userId.slice(-6)}`, `cgu-${userId.slice(-6)}@example.com`, r.rows[0]!.id],
    );

    const deptId = newUuidV7();
    const locId = newUuidV7();
    const catId = newUuidV7();
    eqId = newUuidV7();
    await migrator.query(
      `INSERT INTO departments (id, code, name, updated_at) VALUES ($1, $2, 'Cal Dept', now())`,
      [deptId, `CD-${deptId.slice(-6)}`],
    );
    await migrator.query(
      `INSERT INTO locations (id, code, name, updated_at) VALUES ($1, $2, 'Cal Loc', now())`,
      [locId, `CL-${locId.slice(-6)}`],
    );
    await migrator.query(
      `INSERT INTO equipment_categories (id, code, name, updated_at) VALUES ($1, $2, 'Cal Cat', now())`,
      [catId, `CC-${catId.slice(-6)}`],
    );
    await migrator.query(
      `INSERT INTO equipment (id, equipment_code, name, category_id, manufacturer, model, serial_number, department_id, location_id, calibration_required, calibration_interval_days, acceptance_criteria, updated_at)
       VALUES ($1, $2, 'Cal Gauge', $3, 'Mitutoyo', 'M1', $4, $5, $6, true, 365, '+/- 0.01', now())`,
      [eqId, `CEQ-${eqId.slice(-6)}`, catId, `CSN-${eqId.slice(-6)}`, deptId, locId],
    );

    calId = newUuidV7();
    await app.query(
      `INSERT INTO calibration_records (id, equipment_id, performed_on, result, performed_by_type, performed_by_name, recorded_by_user_id)
       VALUES ($1, $2, '2026-12-26', 'FAIL', 'INTERNAL', 'Lab Tech', $3)`,
      [calId, eqId, userId],
    );
    invId = newUuidV7();
    await app.query(
      `INSERT INTO investigations (id, equipment_id, calibration_record_id, trigger_result, status, opened_by_user_id, updated_at)
       VALUES ($1, $2, $3, 'FAIL', 'OPEN', $4, now())`,
      [invId, eqId, calId, userId],
    );
  });

  afterAll(async () => {
    await app.end();
    await migrator.end();
  });

  it('denies UPDATE, DELETE, TRUNCATE on calibration_records for both app role and owner', async () => {
    expect(
      await sqlState(app, `UPDATE calibration_records SET result = 'PASS' WHERE id = $1`, [calId]),
    ).toBe(PERMISSION_DENIED);
    expect(await sqlState(app, `DELETE FROM calibration_records WHERE id = $1`, [calId])).toBe(
      PERMISSION_DENIED,
    );
    expect(
      await sqlState(migrator, `UPDATE calibration_records SET result = 'PASS' WHERE id = $1`, [
        calId,
      ]),
    ).toBe(RESTRICT_VIOLATION);
    expect(await sqlState(migrator, `DELETE FROM calibration_records WHERE id = $1`, [calId])).toBe(
      RESTRICT_VIOLATION,
    );
    // FK from investigations blocks bare TRUNCATE (0A000); CASCADE hits our trigger (23001).
    expect(await sqlState(migrator, `TRUNCATE calibration_records`)).toBe('0A000');
    expect(await sqlState(migrator, `TRUNCATE calibration_records CASCADE`)).toBe(
      RESTRICT_VIOLATION,
    );
  });

  it('rejects CONDITIONAL_RESTRICTED_USE without restriction_description (AC-CAL-03)', async () => {
    expect(
      await sqlState(
        app,
        `INSERT INTO calibration_records (id, equipment_id, performed_on, result, restriction_description, performed_by_type, performed_by_name, recorded_by_user_id)
         VALUES ($1, $2, '2026-12-26', 'CONDITIONAL_RESTRICTED_USE', '   ', 'INTERNAL', 'Lab', $3)`,
        [newUuidV7(), eqId, userId],
      ),
    ).toBe(CHECK_VIOLATION);
  });

  it('blocks DELETE and TRUNCATE on investigations and DELETE on certificates', async () => {
    expect(await sqlState(app, `DELETE FROM investigations WHERE id = $1`, [invId])).toBe(
      PERMISSION_DENIED,
    );
    expect(await sqlState(migrator, `DELETE FROM investigations WHERE id = $1`, [invId])).toBe(
      RESTRICT_VIOLATION,
    );
    expect(await sqlState(migrator, `TRUNCATE investigations`)).toBe(RESTRICT_VIOLATION);
    expect(await sqlState(app, `DELETE FROM certificates`)).toBe(PERMISSION_DENIED);
  });
});
