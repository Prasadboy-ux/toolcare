# ToolCare Full System Audit

**Date:** 2026-12-29  
**Audit Revision:** Post-Handover Remediation & Complete Verification  
**Repository:** `D:\learning\tool-care` (branch `chore/repo-polish`, remote `origin` `https://github.com/Prasadboy-ux/toolcare.git`)  
**Scope:** Monorepo (`apps/web`, `packages/domain`, `packages/db`, `infra`, `scripts`, docs)

---

## 1. Executive Summary

ToolCare is a Next.js 16 / React 19 / TypeScript / Prisma 7 / PostgreSQL 17 calibration, equipment, and QMS workspace. Across the prior OpenCode remediation pass and this Antigravity handover engineering pass, all critical, high, and medium software defects recorded in [REMEDIATION_TRACKER.md](REMEDIATION_TRACKER.md) have been resolved in code, schema/migrations (`20261229150000_v2_f006_f032_f033_integrity`), UI components, and automated tests.

**Overall Technical Posture:** **ACCEPTED AS HARDENED SOFTWARE ENGINEERING BASELINE** (with explicit operational deployment prerequisites documented prior to live production/laboratory cutover). Passing software verification **does not** constitute ISO/IEC 17025 laboratory accreditation or operational validation.

> **Design Tooling Note:** UI edits in this handover (`settings-client.tsx`, `investigation-detail-client.tsx`, `uncertainty-client.tsx`, `calibration-workflow-client.tsx`) were **not reviewed via `better-design` MCP** because the monthly MCP call quota (`300/300`) was exhausted until December 31. Visual behavior, accessibility (`axe-core` WCAG 2.1 AA), and responsive layouts (`375/768/1280 px`) were verified via Playwright E2E and TypeScript/`next build --webpack`.

### Executed Verification Summary (Post-Final Code Edits)

- `pnpm format:check` — **PASS** (`All matched files use Prettier code style`)
- `pnpm lint` — **PASS** (`eslint .`, including raw-SQL safety rules, 0 errors/warnings)
- `pnpm typecheck` — **PASS** (`@toolcare/db`, `@toolcare/domain`, `@toolcare/web` `next typegen && tsc --noEmit`)
- `pnpm test` — **PASS**:
  - `@toolcare/domain`: `11` test files, `521` passed (`0` failed)
  - `@toolcare/db`: `0` unit files (integration tests separated into `test:integration`)
  - `@toolcare/web`: `14` test files, `98` passed (`0` failed)
- `pnpm test:integration` (PostgreSQL 17 on `127.0.0.1:54329`, isolated `toolcare_test` DB) — **PASS**:
  - `@toolcare/db`: `6` test files, `29` passed (`0` failed)
  - `@toolcare/web`: `13` test files, `49` passed (`0` failed; includes `p10-perf.integration.test.ts` P95 latency & `phase3-remediation.integration.test.ts` 5/5)
- `pnpm --filter @toolcare/web exec next build --webpack` — **PASS** (`99` routes + Proxy middleware compiled; default Turbopack `next build` hit Windows sandbox NTFS junction permission `os error 5` on `.next/node_modules/pino-*`)
- `pnpm --filter @toolcare/web test:e2e -- --workers=2` — **PASS (`131 passed, 4 skipped, 0 failed` in `1.7m`)**:
  - The 4 skipped cases are `e2e/workflows.spec.ts:112` and `e2e/workflows.spec.ts:184` intentionally skipped on `mobile-375` and `tablet-768` so destructive workflows execute once cleanly on `desktop-1280` (both passed).

---

## 2. Finding Resolution Lifecycle (`Original Status -> Fix -> Evidence -> Remaining Risk`)

### Architecture, Verification & Documentation Findings (`F-001` .. `F-004`)

- **F-001 (HIGH):** _Original:_ Integration & E2E suites unexecuted -> _Fix:_ Executed complete static, unit, DB/web integration (`toolcare_test`), webpack production build, and Playwright E2E checks -> _Evidence:_ `619` unit + `78` integration + `131` E2E passed (`4` non-desktop mutation skips) -> _Remaining risk:_ Turbopack junction creation on restricted Windows hosts; CI Linux runner still needed for PR automation.
- **F-002 (MEDIUM):** _Original:_ Generated Prisma client committed in `packages/db/src/generated/prisma` -> _Fix:_ Retained explicit `pnpm db:migrate:deploy; pnpm db:generate` workflow with schema sync verified after `20261229150000` -> _Evidence:_ Schema/migration deploy + `@toolcare/db` typecheck/tests -> _Remaining risk:_ Requires contributor discipline to re-run `db:generate` on schema changes.
- **F-003 (MEDIUM):** _Original:_ V2 modules partially disconnected -> _Fix:_ Wired traceability gate (`F-009`), conformity (`F-015`), certificate generation (`F-014`), workflow sync (`F-020`), approval policies (`F-025`), and scoped authZ (`F-012`) end-to-end across services and UI -> _Evidence:_ `v2-remediation`, `v2-security-iso`, `phase3-remediation` integration tests + E2E -> _Remaining risk:_ Operational lab SOPs govern cross-module QMS usage.
- **F-004 (LOW):** _Original:_ Overlapping root markdown reports -> _Fix:_ Consolidated `README.md` Documentation index distinguishing the 6 Current Canonical Audit Reports from superseded Historical Milestone Archives -> _Evidence:_ Updated `README.md` + aligned all 6 canonical reports -> _Remaining risk:_ Contributors must update canonical docs rather than adding unindexed root files.

### Domain & Metrology Findings (`F-005` .. `F-010`)

- **F-005 (MEDIUM):** _Original:_ `AVAILABLE + restricted` UI reliance -> _Fix:_ Verified badge/restriction banners on equipment, dashboard, and calibration pages -> _Evidence:_ `status.test.ts` (8), `e2e/workflows.spec.ts` -> _Remaining risk:_ Future custom views must inspect `restrictionFlag` alongside `currentStatus`.
- **F-006 (HIGH):** _Original:_ Uncertainty engine assumed zero covariance -> _Fix:_ Added JCGM 100:2008 §5.2.2 pairwise covariance math, PSD variance guard, `hasUnsupportedCovariance` hard block, explicit `correlationAssumption`, DB persistence, CSV/JSON export, and builder/detail UI -> _Evidence:_ `uncertainty.test.ts` (5), `phase3-remediation.integration.test.ts` -> _Remaining risk:_ Non-linear / Monte Carlo distributions (JCGM 101) remain out of scope.
- **F-007 (MEDIUM) & F-008 (MEDIUM):** _Original:_ Fixed 2-sig-fig rounding & finite unit table -> _Fix:_ Explicit rounding (`roundUncertainty`) & safe throw on unregistered units documented as software scope boundaries -> _Evidence:_ `uncertainty.test.ts` -> _Remaining risk:_ Labs needing custom reporting digits or unregistered physical units (e.g., torque/frequency) require future extension or pre-conversion.
- **F-009 (HIGH) & F-010 (MEDIUM):** _Original:_ Unenforced traceability gate & substring scope matching -> _Fix:_ Replaced substring matching with `SCOPE_EQUIVALENCE_GROUPS`, enforced `assertTraceabilityForApproval` blocking `MISSING`/`INVALID`/`PENDING` & logging issue codes, synced `traceabilityStatus` dynamically in `toCalibrationDto` -> _Evidence:_ `traceability.test.ts` (3), `v2-remediation.integration.test.ts`, `phase3-remediation.integration.test.ts` -> _Remaining risk:_ Lab still validates external certificate authenticity.

### RBAC, API, Security & Frontend Findings (`F-011` .. `F-030`)

- **F-011 (MEDIUM):** Intentional C-02 decision granting `VIEWER` `equipment:export` (now department-scoped via `F-012`) -> documented business acceptance required.
- **F-012 (MEDIUM):** _Original:_ Role-only global access -> _Fix:_ Centralized `authorization.ts` enforcing department + owner/custodian/opener/uploader object-level access for `TECHNICIAN`/`VIEWER` and preserving cross-department QA oversight across all `/api/v1/**` handlers, services, and RSC pages (`/403`) -> _Evidence:_ `authorization.test.ts` (2), `phase3-remediation.integration.test.ts`, static route audit (`107/107` routes guarded by `defineApiRoute`) -> _Remaining risk:_ Multi-tenant SaaS separation between unrelated companies is not intended; single-organization deployment model.
- **F-013 (HIGH) & F-029 (MEDIUM):** _Original:_ Missing technical calibration fields in API/UI -> _Fix:_ Persisted and rendered all ISO 7.5/7.8 fields (`certificateNumber`, `temperatureC`, `humidityPct`, `uncertaintySummary`, `decisionRule`, `procedureDocId`, provider/request links) + Conformity & Certificate panels -> _Evidence:_ `CalibrationFormClient`, `v2-remediation.integration.test.ts`, E2E.
- **F-014 (CRITICAL):** _Original:_ No calibration certificate generation -> _Fix:_ Deterministic PDF 1.4, recursive-sorted canonical snapshot SHA-256, DB-immutable snapshot/PDF triggers, controlled 4-eye lifecycle (`DRAFT -> UNDER_REVIEW -> APPROVED -> ISSUED`), terminal `WITHDRAWN`, `verifyGeneratedCertificateIntegrity`, and direct `ISSUED -> SUPERSEDED` reissue -> _Evidence:_ `pdf.test.ts`, `v2-remediation.integration.test.ts`, `phase3-remediation.integration.test.ts`.
- **F-015 (CRITICAL):** _Original:_ No ILAC G8 decision-rule engine -> _Fix:_ Implemented ILAC G8 conformity evaluator, append-only `ConformityEvaluation` DB table, recorder independence guard, and snapshot binding -> _Evidence:_ `decision-rule.test.ts` (6), `v2-remediation.integration.test.ts`.
- **F-016 (HIGH):** _Original:_ Workflow/cert actor self-approval -> _Fix:_ Enforced distinct actors & conditional step-up reauth across workflow review/approve/release and certificate prepare/review/approve/issue -> _Evidence:_ `v2-remediation.integration.test.ts`, `v2-security-iso.integration.test.ts`.
- **F-017 (HIGH):** _Original:_ Uncertainty self-approval -> _Fix:_ Service rejection + SQL constraint (`F-032`) -> _Evidence:_ `v2-security-iso.integration.test.ts`, `v2-qms-guards.integration.test.ts`.
- **F-018 (HIGH):** _Original:_ Investigation opener/recorder could decide release -> _Fix:_ Service rejection against `openedByUserId` & `calibrationRecord.recordedByUserId`, SQL constraint `investigations_no_self_decision_chk`, UI block notice -> _Evidence:_ `v2-qms-guards.integration.test.ts`, `phase3-remediation.integration.test.ts`.
- **F-019 (MEDIUM):** _Original:_ Observations mutable on superseded records / unordered tolerances -> _Fix:_ Superseded guard + SQL tolerance/uncertainty CHECK constraints -> _Evidence:_ `v2-qms-guards.integration.test.ts`, `v2-remediation.integration.test.ts`.
- **F-020 (MEDIUM):** _Original:_ Calibration request & record desynchronized -> _Fix:_ Atomic `DISPATCHED_OR_IN_LAB -> CALIBRATION_PERFORMED` advance, `409` block on closed/approved requests, `resolveActiveCalibrationRecordId` supersession tracking, UI link + `ReauthDialog` -> _Evidence:_ `phase3-remediation.integration.test.ts`, `calibration-workflow-client.tsx`.
- **F-021 (MEDIUM) & F-026 (MEDIUM) & F-022 (LOW):** Protected by `F-012` scope enforcement, magic-byte + MIME + size file validation, private storage outside web root (`Content-Disposition: attachment` + `nosniff`), and minimal `/api/v1/health` disclosure (`storage.test.ts`, `file-validation.test.ts`, `e2e/security.spec.ts`, `e2e/workflows.spec.ts`).
- **F-023 (HIGH) & F-024 (MEDIUM) & F-025 (MEDIUM):** _Original:_ Weak CSP, missing secret rotation/entropy checks, hidden MFA/competency policy toggles -> _Fix:_ Nonce CSP + Context-matched CSRF (`F-023`); `SESSION_SECRET_PREVIOUS` & `MFA_ENCRYPTION_KEY_PREVIOUS` rotation, prod entropy & weak-pattern rejection, fail-closed `proxy.ts` (`F-024`); admin toggles & `approval-policy-service.ts` (`F-025`) -> _Evidence:_ `csp.test.ts`, `csrf.test.ts`, `env.test.ts`, `crypto.test.ts`, `phase3-remediation.integration.test.ts`, `e2e/security.spec.ts` -> _Remaining risk:_ External vault, HTTPS edge TLS, and staff MFA/competency enrollment are operational deployment duties.
- **F-027 (LOW) & F-028 (MEDIUM) & F-030 (LOW):** UI flows verified via E2E `131 passed` (`axe-core` WCAG 2.1 AA across `375/768/1280 px`, zero console errors); centralized SIEM/alerting (`F-027`) remains **Deferred (operational)**.

### Database Integrity Findings (`F-031` .. `F-034`)

- **F-031 (HIGH) & F-032 (MEDIUM) & F-033 (MEDIUM):** _Original:_ Mutable observations & missing SQL integrity CHECKs -> _Fix:_ Verified `trg_measurement_observations_immutable` (`20261227150000`) plus deployed migration `20261229150000` adding `uncertainty_budgets_no_self_approval_chk`, `investigations_no_self_decision_chk`, `calibration_records_due_after_performed_chk`, `calibration_records_humidity_range_chk`, `calibration_records_temperature_range_chk`, `measurement_observations_tolerance_order_chk`, and `measurement_observations_uncertainty_nonneg_chk` -> _Evidence:_ `29` DB integration tests (`6` files) passed, zero legacy row violations verified on `toolcare_dev`.
- **F-034 (MEDIUM):** _Original:_ Backup restore drill unexecuted -> **Deferred (operational)** -> `scripts/backup-restore.ps1` exists, requires isolated target restore drill and signed RPO/RTO record before go-live.

---

## 3. Final Acceptance Summary

- **Software Engineering Acceptance:** **ACCEPTED** (`format:check`, `lint`, `typecheck`, `619` unit, `78` integration, `--webpack` build, `131` E2E passed).
- **ISO/IEC 17025:2017 Software-Support Readiness:** **SUBSTANTIALLY SUPPORTED (Software Controls Verified)** — not laboratory accreditation.
- **Production Operations Gate:** Blocked only on non-code operational items (`F-034` restore drill, `F-024` prod vault secrets/TLS, `F-025` QA competency/MFA activation & enrollment audit, `F-027` monitoring/alerting, `SEC-005` shared rate limiter if multi-instance).
