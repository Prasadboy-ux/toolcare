# Backend & Database Audit

**Date:** 2026-12-29  
**Method:** Static code inspection + schema/migration review + unit/typecheck evidence.

## API & Service Layer

### Strengths

- Central `defineApiRoute` enforces session, CSRF, origin/fetch-site checks, RBAC permission, reauth, and rate limiting (`apps/web/src/server/route-guard.ts`).
- Zod validation used on many mutating routes.
- Domain logic separated (`packages/domain`) with strong unit coverage.
- Audit events written for key actions.

### Findings

| ID     | Severity | Finding                                             | Evidence                                                             | Recommendation                                                                                                                     |
| ------ | -------- | --------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| BE-001 | High     | Calibration record missing technical fields (fixed) | `calibration-service.ts` / equipment calibrations route before patch | Keep API/UI/schema aligned; add tests for new fields.                                                                              |
| BE-002 | High     | No certificate generation service                   | `certificates-service.ts` only upload/download/withdraw              | Add report generation service with immutable approved snapshots and revisioning.                                                   |
| BE-003 | High     | Workflow stage transitions lack segregation/reauth  | `calibration-workflow-service.advanceCalibrationRequestStage`        | Require distinct reviewer/approver/releaser where policy demands; require reauth for approve/release; enforce state prerequisites. |
| BE-004 | High     | Traceability not enforced at approval/issuance      | traceability service/domain                                          | Block approval when traceability is INVALID/MISSING; persist evaluation evidence.                                                  |
| BE-005 | Medium   | Observation integrity incomplete                    | `addMeasurementObservation` (now blocks superseded)                  | Make observations append-only in DB; prevent edits/deletes; lock after record approval.                                            |
| BE-006 | Medium   | Investigation decision segregation missing          | `decideInvestigation`                                                | Prevent self-decision or require independent reviewer based on lab policy.                                                         |
| BE-007 | Medium   | Object-level authorization missing                  | RBAC role-only checks                                                | Add department/customer/ownership scoping for sensitive records.                                                                   |
| BE-008 | Medium   | Calibration request linkage not synchronized        | `calibrationRequestId` settable but no stage update                  | Transactionally advance request when record created/approved/released.                                                             |
| BE-009 | Low      | General API rate limit is in-memory                 | `rate-limit.ts`                                                      | Use shared store (Redis/DB) for multi-instance deployments.                                                                        |

## Database

### Strengths

- PostgreSQL schema with FKs, unique constraints, enums, indexes.
- Audit log append-only trigger and restricted grants (`20261226070101_init_audit_logs/migration.sql`).
- Calibration supersession unique relation.
- DB guard tests exist for audit immutability and several v2 guards.

### Findings

| ID     | Severity | Finding                                     | Evidence                            | Recommendation                                                                                                                                                              |
| ------ | -------- | ------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DB-001 | High     | Not all critical records immutable          | schema/migrations                   | Add DB triggers/policies for measurement observations, approved uncertainty budgets (already guarded?), calibration certificates/reports, and decision records as required. |
| DB-002 | Medium   | Missing check constraints                   | schema                              | Add checks: `next_due_date >= performed_on` when both set; humidity 0-100; temp range; tolerance min<=max; uncertainty >=0.                                                 |
| DB-003 | Medium   | No DB self-approval constraint              | `uncertainty_budgets`               | Add CHECK/trigger preventing `approved_by_user_id = prepared_by_user_id` (service now enforces).                                                                            |
| DB-004 | Medium   | Soft-delete cascade risks not fully audited | various services                    | Review delete/withdraw flows for orphaned references and historical integrity.                                                                                              |
| DB-005 | Medium   | Backup/restore not validated                | `scripts/backup-restore.ps1` exists | Run restore drill into clean DB; document RPO/RTO evidence.                                                                                                                 |
| DB-006 | Low      | Generated Prisma client committed           | `packages/db/src/generated/prisma`  | Keep regeneration deterministic in CI; avoid manual drift.                                                                                                                  |

## Migration/Operational Notes

- Migrations present through `20261227150000_v2_qms_extensions`.
- Integration tests were not executed in this run; migration apply/rollback safety should be validated in CI against clean Postgres.
- Before production: run `db:migrate:deploy`, seed only controlled data, verify grants for app role, and validate backup restore.
