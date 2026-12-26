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

describe('P4 equipment constraints and append-only status history', () => {
  let app: pg.Client;
  let migrator: pg.Client;
  let deptId: string;
  let locId: string;
  let catId: string;
  let eqId: string;
  let histId: string;

  beforeAll(async () => {
    app = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    migrator = new pg.Client({ connectionString: process.env.TEST_MIGRATION_DATABASE_URL });
    await app.connect();
    await migrator.connect();

    deptId = newUuidV7();
    locId = newUuidV7();
    catId = newUuidV7();
    eqId = newUuidV7();
    histId = newUuidV7();

    await migrator.query(
      `INSERT INTO departments (id, code, name, updated_at) VALUES ($1, $2, 'EQ Guard Dept', now())`,
      [deptId, `D-${deptId.slice(-6)}`],
    );
    await migrator.query(
      `INSERT INTO locations (id, code, name, updated_at) VALUES ($1, $2, 'EQ Guard Loc', now())`,
      [locId, `L-${locId.slice(-6)}`],
    );
    await migrator.query(
      `INSERT INTO equipment_categories (id, code, name, updated_at) VALUES ($1, $2, 'EQ Guard Cat', now())`,
      [catId, `C-${catId.slice(-6)}`],
    );
    await migrator.query(
      `INSERT INTO equipment (id, equipment_code, name, category_id, manufacturer, model, serial_number, department_id, location_id, calibration_required, calibration_interval_days, acceptance_criteria, updated_at)
       VALUES ($1, $2, 'Guard Gauge', $3, 'Mitutoyo', '500-196', $4, $5, $6, true, 365, '+/- 0.02 mm', now())`,
      [eqId, `EQ-${eqId.slice(-6)}`, catId, `SN-${eqId.slice(-6)}`, deptId, locId],
    );
    await app.query(
      `INSERT INTO equipment_status_history (id, equipment_id, previous_status, new_status, reason)
       VALUES ($1, $2, NULL, 'AVAILABLE', 'INIT')`,
      [histId, eqId],
    );
  });

  afterAll(async () => {
    await app.end();
    await migrator.end();
  });

  it('rejects calibration_required=true without positive interval (AC-EQ-03)', async () => {
    expect(
      await sqlState(
        migrator,
        `INSERT INTO equipment (id, equipment_code, name, category_id, manufacturer, model, serial_number, department_id, location_id, calibration_required, calibration_interval_days, acceptance_criteria, updated_at)
         VALUES ($1, $2, 'Bad Gauge', $3, 'Acme', 'X1', $4, $5, $6, true, NULL, '+/- 0.1', now())`,
        [
          newUuidV7(),
          `BAD-${newUuidV7().slice(-6)}`,
          catId,
          `BSN-${newUuidV7().slice(-6)}`,
          deptId,
          locId,
        ],
      ),
    ).toBe(CHECK_VIOLATION);
  });

  it('keeps equipment_status_history append-only for app role and table owner', async () => {
    expect(
      await sqlState(app, `UPDATE equipment_status_history SET reason = 'TAMPER' WHERE id = $1`, [
        histId,
      ]),
    ).toBe(PERMISSION_DENIED);
    expect(
      await sqlState(app, `DELETE FROM equipment_status_history WHERE id = $1`, [histId]),
    ).toBe(PERMISSION_DENIED);
    expect(
      await sqlState(
        migrator,
        `UPDATE equipment_status_history SET reason = 'TAMPER' WHERE id = $1`,
        [histId],
      ),
    ).toBe(RESTRICT_VIOLATION);
    expect(
      await sqlState(migrator, `DELETE FROM equipment_status_history WHERE id = $1`, [histId]),
    ).toBe(RESTRICT_VIOLATION);
    expect(await sqlState(migrator, `TRUNCATE equipment_status_history`)).toBe(RESTRICT_VIOLATION);
  });

  it('denies DELETE on equipment to toolcare_app', async () => {
    expect(await sqlState(app, `DELETE FROM equipment WHERE id = $1`, [eqId])).toBe(
      PERMISSION_DENIED,
    );
  });
});
