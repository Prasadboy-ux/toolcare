import path from 'node:path';
import { config } from 'dotenv';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newUuidV7 } from '@toolcare/domain';

config({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

const PERMISSION_DENIED = '42501';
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

describe('V2 ISO/IEC 17025 immutability triggers and least-privilege grants', () => {
  let app: pg.Client;
  let migrator: pg.Client;
  let userId: string;
  let approverId: string;
  let deptId: string;
  let locId: string;
  let catId: string;
  let eqId: string;
  let calId: string;
  let obsId: string;
  let docId: string;
  let revId: string;
  let budgetId: string;
  let compId: string;

  beforeAll(async () => {
    app = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    migrator = new pg.Client({ connectionString: process.env.TEST_MIGRATION_DATABASE_URL });
    await app.connect();
    await migrator.connect();

    userId = newUuidV7();
    approverId = newUuidV7();
    deptId = newUuidV7();
    locId = newUuidV7();
    catId = newUuidV7();
    eqId = newUuidV7();
    calId = newUuidV7();
    obsId = newUuidV7();
    docId = newUuidV7();
    revId = newUuidV7();
    budgetId = newUuidV7();
    compId = newUuidV7();

    await migrator.query(
      `INSERT INTO roles (id, name, description) VALUES ($1, 'QA_MANAGER', 'QA Manager')
       ON CONFLICT (name) DO NOTHING`,
      [newUuidV7()],
    );
    const roleRow = await migrator.query<{ id: string }>(
      `SELECT id FROM roles WHERE name = 'QA_MANAGER' LIMIT 1`,
    );
    const roleId = roleRow.rows[0]!.id;

    await migrator.query(
      `INSERT INTO users (id, username, email, full_name, password_hash, status, role_id, updated_at)
       VALUES ($1, $2, $3, 'V2 Guard User', 'hash', 'ACTIVE', $4, now()),
              ($5, $6, $7, 'V2 Guard Approver', 'hash', 'ACTIVE', $4, now())`,
      [
        userId,
        `v2g-${userId.slice(-6)}`,
        `v2g-${userId.slice(-6)}@example.com`,
        roleId,
        approverId,
        `v2a-${approverId.slice(-6)}`,
        `v2a-${approverId.slice(-6)}@example.com`,
      ],
    );
    await migrator.query(
      `INSERT INTO departments (id, code, name, updated_at) VALUES ($1, $2, 'V2 Guard Dept', now())`,
      [deptId, `V2D-${deptId.slice(-5)}`],
    );
    await migrator.query(
      `INSERT INTO locations (id, code, name, updated_at) VALUES ($1, $2, 'V2 Guard Loc', now())`,
      [locId, `V2L-${locId.slice(-5)}`],
    );
    await migrator.query(
      `INSERT INTO equipment_categories (id, code, name, updated_at) VALUES ($1, $2, 'V2 Guard Cat', now())`,
      [catId, `V2C-${catId.slice(-5)}`],
    );
    await migrator.query(
      `INSERT INTO equipment (id, equipment_code, name, category_id, manufacturer, model, serial_number, department_id, location_id, calibration_required, calibration_interval_days, acceptance_criteria, updated_at)
       VALUES ($1, $2, 'V2 Guard Meter', $3, 'Fluke', '87V', $4, $5, $6, true, 365, '+/- 0.05%', now())`,
      [eqId, `V2EQ-${eqId.slice(-6)}`, catId, `SN-${eqId.slice(-6)}`, deptId, locId],
    );
    await app.query(
      `INSERT INTO calibration_records (id, equipment_id, performed_on, next_due_date, result, performed_by_type, performed_by_name, recorded_by_user_id)
       VALUES ($1, $2, '2026-01-01', '2027-01-01', 'PASS', 'INTERNAL', 'Lab', $3)`,
      [calId, eqId, userId],
    );
    await app.query(
      `INSERT INTO measurement_observations (id, calibration_record_id, point_label, nominal_value, measured_value, unit, passed)
       VALUES ($1, $2, '10.0 V DC', 10, 10.001, 'V', true)`,
      [obsId, calId],
    );
    await app.query(
      `INSERT INTO controlled_documents (id, doc_code, title, doc_type, owner_user_id, updated_at)
       VALUES ($1, $2, 'Guard SOP', 'SOP', $3, now())`,
      [docId, `SOP-${docId.slice(-6)}`, userId],
    );
    await app.query(
      `INSERT INTO document_revisions (id, document_id, revision_number, status, summary_of_changes, drafted_by_user_id, approved_by_user_id, approved_at)
       VALUES ($1, $2, 1, 'APPROVED', 'Initial release', $3, $3, now())`,
      [revId, docId, userId],
    );
    await app.query(
      `INSERT INTO uncertainty_budgets (id, budget_code, title, measurand, unit, method_procedure_ref, calculation_methodology, combined_uncertainty, effective_dof, coverage_factor_k, coverage_probability_pct, expanded_uncertainty, status, prepared_by_user_id, approved_by_user_id, approved_at, updated_at)
       VALUES ($1, $2, 'Guard Budget', 'DC V', 'V', 'SOP-1', 'GUM', 0.002, 50, 2.0, 95, 0.004, 'DRAFT', $3, NULL, NULL, now())`,
      [budgetId, `UB-${budgetId.slice(-6)}`, userId],
    );
    await app.query(
      `INSERT INTO uncertainty_components (id, budget_id, symbol, description, component_type, distribution, input_value, unit, divisor, sensitivity_coeff, standard_uncertainty, contribution_pct, sort_order)
       VALUES ($1, $2, 'u_1', 'Ref standard', 'TYPE_B', 'NORMAL', 0.002, 'V', 2, 1, 0.001, 100, 0)`,
      [compId, budgetId],
    );
    await app.query(
      `UPDATE uncertainty_budgets SET status = 'APPROVED', approved_by_user_id = $2, approved_at = now() WHERE id = $1`,
      [budgetId, approverId],
    );
  });

  afterAll(async () => {
    await app.end();
    await migrator.end();
  });

  it('denies DELETE on append-only measurement_observations, impartiality_records, environmental_logs, intermediate_checks, and approval_records for toolcare_app', async () => {
    for (const table of [
      'measurement_observations',
      'impartiality_records',
      'environmental_logs',
      'intermediate_checks',
      'approval_records',
      'document_revisions',
      'uncertainty_budgets',
    ]) {
      expect(await sqlState(app, `DELETE FROM ${table}`), `DELETE on ${table}`).toBe(
        PERMISSION_DENIED,
      );
    }
  });

  it('enforces trigger-level immutability on measurement_observations even for migrator role', async () => {
    await expect(
      migrator.query(`UPDATE measurement_observations SET measured_value = 9.5 WHERE id = $1`, [
        obsId,
      ]),
    ).rejects.toThrow();
    await expect(
      migrator.query(`DELETE FROM measurement_observations WHERE id = $1`, [obsId]),
    ).rejects.toThrow();
  });

  it('blocks silent edits on APPROVED document_revisions while permitting transition to OBSOLETE', async () => {
    await expect(
      app.query(
        `UPDATE document_revisions SET summary_of_changes = 'Tampered text' WHERE id = $1`,
        [revId],
      ),
    ).rejects.toThrow();

    await app.query(`UPDATE document_revisions SET status = 'OBSOLETE' WHERE id = $1`, [revId]);
    await expect(
      app.query(`UPDATE document_revisions SET status = 'APPROVED' WHERE id = $1`, [revId]),
    ).rejects.toThrow();
  });

  it('blocks edits to components or metrics of APPROVED uncertainty budgets while permitting SUPERSEDED transition', async () => {
    await expect(
      app.query(`UPDATE uncertainty_components SET input_value = 0.005 WHERE id = $1`, [compId]),
    ).rejects.toThrow();
    await expect(
      app.query(`DELETE FROM uncertainty_components WHERE id = $1`, [compId]),
    ).rejects.toThrow();
    await expect(
      app.query(`UPDATE uncertainty_budgets SET expanded_uncertainty = 0.001 WHERE id = $1`, [
        budgetId,
      ]),
    ).rejects.toThrow();

    await app.query(`UPDATE uncertainty_budgets SET status = 'SUPERSEDED' WHERE id = $1`, [
      budgetId,
    ]);
    await expect(
      app.query(`UPDATE uncertainty_budgets SET status = 'APPROVED' WHERE id = $1`, [budgetId]),
    ).rejects.toThrow();
  });

  it('blocks DELETE on ISO compliance requirements for toolcare_app', async () => {
    expect(await sqlState(app, `DELETE FROM iso_compliance_requirements`)).toBe(PERMISSION_DENIED);
  });

  it('F-032/F-033/F-018: enforces uncertainty no-self-approval, investigation no-self-decision, calibration date ordering, and metrology bounds in Postgres CHECK constraints', async () => {
    const draftBudgetId = newUuidV7();
    await app.query(
      `INSERT INTO uncertainty_budgets (id, budget_code, title, measurand, unit, method_procedure_ref, calculation_methodology, combined_uncertainty, effective_dof, coverage_factor_k, coverage_probability_pct, expanded_uncertainty, status, prepared_by_user_id, updated_at)
       VALUES ($1, $2, 'Self Check Budget', 'DC V', 'V', 'SOP-1', 'GUM', 0.002, 50, 2.0, 95, 0.004, 'DRAFT', $3, now())`,
      [draftBudgetId, `UB-CHK-${draftBudgetId.slice(-6)}`, userId],
    );
    expect(
      await sqlState(
        app,
        `UPDATE uncertainty_budgets SET status = 'APPROVED', approved_by_user_id = $2, approved_at = now() WHERE id = $1`,
        [draftBudgetId, userId],
      ),
    ).toBe(CHECK_VIOLATION);

    expect(
      await sqlState(
        app,
        `INSERT INTO calibration_records (id, equipment_id, performed_on, next_due_date, result, performed_by_type, performed_by_name, recorded_by_user_id)
         VALUES ($1, $2, '2026-06-01', '2026-05-01', 'PASS', 'INTERNAL', 'Lab', $3)`,
        [newUuidV7(), eqId, userId],
      ),
    ).toBe(CHECK_VIOLATION);

    expect(
      await sqlState(
        app,
        `INSERT INTO calibration_records (id, equipment_id, performed_on, result, performed_by_type, performed_by_name, humidity_pct, recorded_by_user_id)
         VALUES ($1, $2, '2026-06-01', 'PASS', 'INTERNAL', 'Lab', 120, $3)`,
        [newUuidV7(), eqId, userId],
      ),
    ).toBe(CHECK_VIOLATION);

    expect(
      await sqlState(
        app,
        `INSERT INTO calibration_records (id, equipment_id, performed_on, result, performed_by_type, performed_by_name, temperature_c, recorded_by_user_id)
         VALUES ($1, $2, '2026-06-01', 'PASS', 'INTERNAL', 'Lab', -150, $3)`,
        [newUuidV7(), eqId, userId],
      ),
    ).toBe(CHECK_VIOLATION);

    expect(
      await sqlState(
        app,
        `INSERT INTO measurement_observations (id, calibration_record_id, point_label, nominal_value, measured_value, unit, tolerance_min, tolerance_max, passed)
         VALUES ($1, $2, 'Bad Tol', 10, 10, 'mm', 12, 8, false)`,
        [newUuidV7(), calId],
      ),
    ).toBe(CHECK_VIOLATION);

    expect(
      await sqlState(
        app,
        `INSERT INTO measurement_observations (id, calibration_record_id, point_label, nominal_value, measured_value, unit, expanded_uncertainty, passed)
         VALUES ($1, $2, 'Neg U', 10, 10, 'mm', -0.01, true)`,
        [newUuidV7(), calId],
      ),
    ).toBe(CHECK_VIOLATION);

    const badCalId = newUuidV7();
    await app.query(
      `INSERT INTO calibration_records (id, equipment_id, performed_on, result, performed_by_type, performed_by_name, recorded_by_user_id)
       VALUES ($1, $2, '2026-06-01', 'FAIL', 'INTERNAL', 'Lab', $3)`,
      [badCalId, eqId, userId],
    );
    expect(
      await sqlState(
        app,
        `INSERT INTO investigations (id, equipment_id, calibration_record_id, trigger_result, status, decision, decision_notes, opened_by_user_id, decided_by_user_id, decided_at, updated_at)
         VALUES ($1, $2, $3, 'FAIL', 'CLOSED', 'RELEASE_UNRESTRICTED', 'Self release', $4, $4, now(), now())`,
        [newUuidV7(), eqId, badCalId, userId],
      ),
    ).toBe(CHECK_VIOLATION);
  });
});
