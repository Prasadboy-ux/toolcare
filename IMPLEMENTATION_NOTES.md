# ToolCare — Implementation Notes

This file records every conflict, gap, owner decision and environment deviation encountered while implementing the specification in `assets/docs/`. Nothing here was silently resolved.

Last updated: Phase P2–P10 kickoff (all owner decisions C-01..C-13 recorded).

## 1. Where the specification lives

The task brief refers to a `docs/` folder. The specification is actually in `assets/docs/` (29 files, including the 20 named in the brief). `IMPLEMENTATION_PLAN.md` shows `docs/` at the repository root. The files were left where they are; no specification document was edited or moved.

## 2. Document conflicts, gaps, and resolutions

Status values: **RESOLVED** (owner decision recorded), **PROPOSED** (conservative default applied).

| ID | Documents | Conflict or gap | Resolution / Applied handling | Status |
|----|-----------|-----------------|-------------------------------|--------|
| C-01 | DATABASE_DESIGN §3 (investigations), NOTIFICATION_DESIGN §2 vs PRD FR-CAL-05, DATABASE_DESIGN §7 | DATABASE and NOTIFICATION say an investigation is opened by a FAIL **or conditional** result; PRD FR-CAL-05 says only FAIL. | **Owner decision:** Both `FAIL` and `CONDITIONAL_RESTRICTED_USE` open an Investigation. Only `FAIL` sets `OUT_OF_SERVICE`. `CONDITIONAL_RESTRICTED_USE` displays a visible restriction flag and banner, never plain `AVAILABLE`. | RESOLVED |
| C-02 | AUTHENTICATION_AUTHORIZATION §2.2 | `equipment:export` is allowed for VIEWER but denied for TECHNICIAN. | **Owner decision:** Intentional. `VIEWER` may export equipment; `TECHNICIAN` may not. Tested explicitly in the RBAC matrix suite. | RESOLVED |
| C-03 | AUTHENTICATION_AUTHORIZATION §2.2 vs API_SPECIFICATION, PAGE_INVENTORY | Permissions referenced in API/pages without matrix rows: `user:read`, `user:unlock`, `department:read`, `location:read`, `category:read`, `category:manage`, `investigation:read`, `notification:read`, `notification:test`, `settings:read`, `settings:update`, `calibration:schedule`. | **Conservative choice (per owner instruction):** `user:read` and `user:unlock` = `SUPER_ADMIN`, `ADMIN` (`user:unlock` requires re-auth); `department:read`, `location:read`, `category:read` = all 6 roles; `department:manage`, `location:manage`, `category:manage` = `SUPER_ADMIN`, `ADMIN`, `QA_MANAGER`; `investigation:read` = `SUPER_ADMIN`, `ADMIN`, `QA_MANAGER`, `QA_ENGINEER`; `calibration:schedule` = `calibration:record` roles (`SUPER_ADMIN`, `ADMIN`, `QA_MANAGER`, `QA_ENGINEER`); `notification:read` = all 6 roles (own only); `notification:test` = `SUPER_ADMIN`, `ADMIN` (own email only); `settings:read` and `settings:update` = `SUPER_ADMIN`, `ADMIN` (`settings:update` requires re-auth). | RESOLVED |
| C-04 | TEST_PLAN AC-XUA-01 vs AUTHENTICATION_AUTHORIZATION §2.2 | AC-XUA-01 says a TECHNICIAN "cannot read calibration results beyond their permission", while the matrix grants `calibration:read` to TECHNICIAN. | Matrix is authoritative: `TECHNICIAN` can read calibrations. `AC-XUA-01` tests negative permissions that `TECHNICIAN` does not hold (`calibration:record`, `calibration:correct`, `investigation:read`, `investigation:update`, `investigation:decide`, `equipment:create`, `equipment:export`, `audit:read`, `audit:export`, `user:create`). | RESOLVED |
| C-05 | PRD FR-ADM-01 vs matrix and API | PRD says "Administrators … soft-delete accounts". Matrix and API restrict `user:delete` to `SUPER_ADMIN`. PRD lists "deactivate" and "suspend". | **Conservative choice (per owner instruction):** Matrix and API win. Only `SUPER_ADMIN` may soft-delete (`user:delete`, sets `DEACTIVATED` + `deleted_at`, revokes all sessions, requires re-auth). `ADMIN` and `SUPER_ADMIN` may suspend (`user:suspend`, sets `SUSPENDED`, revokes all sessions, requires re-auth). Neither action may target the actor's own account. `ADMIN` cannot create, assign, edit, suspend, revoke sessions for, reset password for, or delete a `SUPER_ADMIN`. The last active `SUPER_ADMIN` guard covers role demotion, suspension, and soft-delete in both the service layer and a PostgreSQL trigger (`guard_last_super_admin`). | RESOLVED |
| C-06 | TRD §1 and D-02 vs Auth.js capability | Auth.js v5 Credentials provider defaults to JWT sessions, not DB sessions. | **Owner decision:** Do **not** override Auth.js JWT behavior. Use Auth.js (`next-auth/providers/credentials`) strictly for credential verification (`verifyUserCredentials`). Implement a first-party DB-backed session layer: 256-bit opaque random token in `HttpOnly`, `Secure` (production), `SameSite=Strict`, `Path=/` cookie (`__Host-toolcare_session` in production); SHA-256 hash stored in `sessions`; per-request validation enforcing idle (30 min) and absolute (12 h) timeouts; rotation on login, MFA verification, and privilege change; logout, logout-all, and admin session revocation. | RESOLVED |
| C-07 | FILE_STORAGE_DESIGN §3 vs API_SPECIFICATION §10, AC-CAL-06, DATABASE_DESIGN | Standalone upload vs transactional link, and attaching certificates to maintenance records without mutating append-only `calibration_records`. | **Owner decision:** Certificates may be uploaded standalone (`POST /api/v1/certificates`). A calibration links a certificate only at creation (`calibration_records.certificate_id`, set on INSERT only). `calibration_records` is **never** updated. Maintenance records may attach a certificate (`maintenance_records.certificate_id`) while `OPEN`. | RESOLVED |
| C-08 | DASHBOARD_DESIGN §2–3 vs DATABASE_DESIGN §7, NOTIFICATION_DESIGN | KPI label said "30 days" while status rule defaults to 14 days and notifications use 30/14/7. | **Owner decision:** `calibration_due_window_days` is a DB setting (default `14`). `reminder_window_days` is a separate DB setting (default `[30, 14, 7]`). Dashboard KPI labels read the configured setting dynamically, never hard-coded text. | RESOLVED |
| C-09 | ARCHITECTURE §6, DATABASE_DESIGN §7 | Status depends on "today"; job lag could leave a past-due item stored as `AVAILABLE`. | Stored `current_status` is recomputed transactionally on every relevant write and by the daily check job. Displayed status is **also** derived at read time via the pure `deriveEquipmentStatus()` function so overdue items are never rendered as `AVAILABLE` even if the job is late. | RESOLVED |
| C-10 | PRD §6.5, DATABASE_DESIGN §7 | Status enum has five values; restriction flag needs visible representation. | `deriveEquipmentStatus()` returns `{ status, restricted, reasons }`. Whenever `restricted` is true, the UI shows a visible "Restricted Use" badge and warning banner — never plain `AVAILABLE`. | RESOLVED |
| C-11 | DATABASE_DESIGN §3 vs PAGE_INVENTORY | `equipment_categories` had no dedicated page in `PAGE_INVENTORY.md`. | **Owner decision:** Equipment categories are an admin master-data page (`/admin/categories`) in V1. | RESOLVED |
| C-12 | NOTIFICATION_DESIGN §2, USER_PERSONAS | Recipients include "department head", but no column existed. | **Owner decision:** Add nullable `departments.head_user_id` referencing `users.id` (`ON DELETE SET NULL` / restricted on delete of dept). Used for `MAINTENANCE_OPEN` notifications. | RESOLVED |
| C-13 | AUTHENTICATION_AUTHORIZATION §1.6, §2.4 | Mandatory-MFA admins without TOTP enrolled cannot reach `/profile` if a pending session only allows `/mfa`. | **Conservative choice (per owner instruction):** A mandatory-MFA user (`SUPER_ADMIN` or `ADMIN`) with `mfa_enabled = false` receives a restricted `MFA_ENROLL_REQUIRED` session that may access **only** `/mfa`, `GET /api/v1/auth/me`, `POST /api/v1/auth/mfa/enroll/start`, `POST /api/v1/auth/mfa/enroll/confirm`, and `POST /api/v1/auth/logout`. No other API route or app page is accessible until enrollment finishes and the session is rotated to `ACTIVE`. | RESOLVED |
| C-14 | DATABASE_DESIGN §8 | `equipment_code` unique across soft-deleted rows; serial unique per manufacturer where not deleted. | `equipment_code` uses a plain unique constraint (reserved forever after soft delete). Serial number uses a partial unique index on `(lower(manufacturer), lower(serial_number)) WHERE serial_number IS NOT NULL AND manufacturer IS NOT NULL AND deleted_at IS NULL`. | RESOLVED |
| C-15 | PAGE_INVENTORY #17 vs DESIGN_SPECIFICATION §3 | Equipment detail has an Investigations tab, while `investigation:read` is `QA_ENGINEER+`. | Tab is hidden and `/api/v1/investigations` returns `403 FORBIDDEN` below `QA_ENGINEER`. | RESOLVED |
| C-16 | UI_UX_GUIDELINES §2 vs §9 | `#E8ECF2` border token fails WCAG 1.4.11 (3:1) for control borders; `#4169F5` as small text on `#F5F7FA` is ~4.3:1 (< 4.5:1). | Retain documented tokens for dividers and card borders. Add derived accessible tokens in the same hues: `--color-input` `#7B879C` (3.6:1), `--color-royal-strong` `#2D4FD6` (6.1:1), `--color-muted` `#4B5568` (7.5:1). | PROPOSED |

## 3. Decisions D-01 to D-12 (DOCUMENTATION_REVIEW §4)

| ID | Choice | Notes |
|----|--------|-------|
| D-01 | Single-company V1 | No tenant column anywhere. |
| D-02 | Auth.js Credentials for credential verification only + first-party DB-backed sessions | Updated per owner decision on C-06. |
| D-03 | MFA mandatory for `SUPER_ADMIN` and `ADMIN`, optional for others | Enforced with `MFA_ENROLL_REQUIRED` / `MFA_PENDING` session states (C-13). |
| D-04 | Re-authentication window 5 minutes | Configurable via `REAUTH_WINDOW_MINUTES`. |
| D-05 | Hosting undecided | Nothing deployed. Plain Node.js server behind any TLS reverse proxy. |
| D-06 | Private volume now, S3-compatible later | `StorageAdapter` interface (`put`, `get`, `delete`, `exists`). |
| D-07 | Commercial model undecided | No pricing anywhere in code or copy. |
| D-08 | Third-party penetration test recommended | Marked as Owner Action in `RELEASE_CHECKLIST.md`. |
| D-09 | Audit hash chaining deferred to V1.1 | |
| D-10 | Retention: company policy, minimum 7 years | No automatic physical deletion. Configurable in settings (default 7 years). |
| D-11 | Release from `OUT_OF_SERVICE` by `QA_MANAGER`, `ADMIN`, or `SUPER_ADMIN` | `QA_ENGINEER` denied (`AC-CAL-07`). Requires re-authentication (`AUTH §2.5`). |
| D-12 | Certificate required before closing a calibration is configurable | Setting `require_certificate_on_calibration`, default `false`. |

## 4. Environment deviations (this machine)

| ID | Required | Actual | Handling |
|----|----------|--------|----------|
| E-01 | Local Docker PostgreSQL 16 | Docker and WSL are not installed. A PostgreSQL **17.11** install exists in `C:\Program Files\PostgreSQL\17`. | Private PG 17 cluster in `.local/pgdata` (`127.0.0.1:54329`, git-ignored). `docker-compose.yml` (PG 16 + Mailpit) and CI (PG 16) are provided, but Docker Compose has not been run here. |
| E-02 | Mailpit as local SMTP capture | Not installed locally. | `docker-compose.yml` configures Mailpit (`1025` SMTP / `8025` UI). For local no-Docker testing, `scripts/smtp-capture.mjs` provides a minimal SMTP capture server on `127.0.0.1:1025` saving captured messages as JSON under `.local/mail-capture/` (git-ignored) and exposing `GET http://127.0.0.1:8025/api/v1/messages`. |
| E-03 | Network | Sandbox has no network. | Package installs, `next build` (Turbopack junction restriction in Windows sandbox), Playwright cross-process loopback, and `pnpm audit` run outside the sandbox. No external app services or real SMTP are contacted. |
| E-04 | Prisma 7 transitive advisories | `prisma@7.10.1` pulled vulnerable `effect<=3.22.0` and `mysql2<=3.24.6`. | Narrowed `pnpm-workspace.yaml` overrides (`effect: '^3.22.1'`, `mysql2: '^3.24.7'`). `prisma generate` succeeds and `pnpm audit --audit-level=high` reports 0 vulnerabilities. |

## 5. Brand assets

`assets/logo/` contains two PNG files and no SVG (`ToolCare Precision Equipment Logo.png` and `Blue Gear Caliper Quality Badge.png`). `apps/web/scripts/prepare-brand.mjs` crops white margins via pixel bounding box and resizes without redrawing. Originals stay untouched in `assets/logo/`. Owner may supply an SVG later to replace them.

## 6. Additional P2–P10 conservative choices

- **Session revocation vs hard delete:** `toolcare_app` has `SELECT, INSERT, UPDATE` only on `sessions` (no `DELETE`); sessions are invalidated via `revoked_at`.
- **Single-use tokens:** `password_reset_tokens` and `activation_tokens` store SHA-256 hashes only; `used_at` marks consumption.
- **Breached password check (`AUTH §1.1`):** Offline bundled set of common breached passwords (no external HaveIBeenPwned API call, respecting the air-gapped / no-external-service rule).
- **CSV formula injection protection:** All CSV export cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed with `'` before RFC 4180 quoting.
- **Audit summary redaction:** `writeAuditLog()` strips/redacts any sensitive key before writing to `audit_logs`, in addition to pino logger redaction.
- **PowerShell script caveat:** `scripts/local-db.ps1` uses direct `postgres.exe` spawning + `pg_isready` polling for reliable Windows execution. Pass commands with `--` flags via quoted arguments or `package.json` scripts.
