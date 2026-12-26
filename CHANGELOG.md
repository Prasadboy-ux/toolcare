# Changelog

All notable changes are recorded here, one section per development phase (DEVELOPMENT_ROADMAP.md).
Format follows [Keep a Changelog](https://keepachangelog.com/); versions are pre-release until V1 passes the release gates.

## [Unreleased]

### P1 — Project foundation

#### Added

- pnpm monorepo: `apps/web` (Next.js App Router, TypeScript strict), `packages/db` (Prisma), `packages/domain` (pure logic).
- Tailwind CSS with the design tokens from `UI_UX_GUIDELINES.md` (brand colours, status colours, Inter, 4 px grid, 12 px card radius).
- Application shell: navy sidebar (full at ≥1200 px, icons at 768–1199 px, bottom sheet below 768 px), top bar, skip link, focus ring, reduced-motion support, message catalog.
- Pages from `PAGE_INVENTORY.md`: `/dashboard` (empty state, no figures), `/403`, `/404`, `/500`.
- `GET /api/v1/health` (status only; 503 when the database is unreachable).
- Stable API error envelope helper and server-assigned request IDs.
- Security headers on every response; per-request nonce Content-Security-Policy.
- Environment validation with Zod at server start; `.env.example` with placeholders only.
- pino logger with redaction of passwords, tokens, session IDs, MFA secrets and certificate content.
- Prisma 7 with a first migration: `audit_logs` table, update/delete/truncate rejected by trigger, two database roles (`toolcare_migrator` owner, `toolcare_app` least-privilege).
- `domain`: `DD MMM YYYY` formatter and company-local "today" helper.
- Local development database script (`scripts/local-db.ps1`) and `docker-compose.yml`.
- GitHub Actions workflow (install, format, lint, type check, unit, integration and end-to-end tests, build, dependency audit).
- Tests: unit (domain, env, logger, error envelope, CSP, navigation, catalog), integration (audit immutability and least privilege against PostgreSQL), end-to-end at 375, 768 and 1280 px (shell behaviour, security headers, registration paths return 404, health).
- `IMPLEMENTATION_NOTES.md` with documentation conflicts, decisions D-01 to D-12 and environment deviations.

#### Deviations

See `IMPLEMENTATION_NOTES.md` sections 2 and 4.

### P2 — Authentication, MFA, sessions and user administration

#### Added

- `@toolcare/domain`: UUIDv7 generator (`newUuidV7`), exhaustive typed RBAC matrix (`PERMISSION_MATRIX`, 6 roles × 42 permissions, `canAssignRole`, `canModifyUserWithRole`), password policy with offline breached-password check, lockout state transitions (`AUTH §1.3`).
- Database migration `20261226070000_p2_auth_rbac_users_settings`: `roles`, `permissions`, `role_permissions`, `users`, `sessions`, `password_reset_tokens`, `activation_tokens`, `mfa_recovery_codes`, `login_attempts`, `company_settings`, and PostgreSQL trigger `users_guard_last_super_admin` protecting the last active `SUPER_ADMIN`.
- Auth.js (`next-auth/providers/credentials`) used strictly for credential verification (`verifyUserCredentials`) paired with a first-party DB-backed session layer: opaque 256-bit random token in `HttpOnly`, `Secure` (prod), `SameSite=Strict` cookie (`__Host-toolcare_session` in prod), SHA-256 hash stored in `sessions`, 30 min idle / 12 h absolute timeout, rotation on login/MFA/privilege change, logout, logout-all, and admin revocation (`C-06`, `D-02`).
- Mandatory TOTP MFA with recovery codes for `ADMIN` and `SUPER_ADMIN` using restricted `MFA_ENROLL_REQUIRED` / `MFA_PENDING` sessions (`C-13`, `D-03`).
- Step-up re-authentication modal and `POST /api/v1/auth/reauthenticate` (5-minute window, `D-04`; returns HTTP `403` `REAUTH_REQUIRED`).
- Admin user management APIs and UI (`/admin/users`, `/admin/users/new`, `/admin/users/[id]`, `/admin/settings`), profile/security (`/profile`), login, MFA, activation, and password reset flows.
- Generic login/reset/activation responses, Argon2id password hashing, IP+account rate limiting, and `AC-AUTH-01..11` / `AC-ADM-01..07` integration tests.

### P3 — Master data and RBAC enforcement

#### Added

- Migration `20261226080000_p3_master_data`: `departments` (with nullable `head_user_id` FK, `C-12`), `locations`, and `equipment_categories` (`C-11`).
- CRUD APIs (`/api/v1/departments`, `/api/v1/locations`, `/api/v1/categories`) and admin pages (`/admin/departments`, `/admin/locations`, `/admin/categories`).
- Seed data in `packages/db/src/seed.ts` with fictional `@example.com` demo users and `DEMO-*` master data.
- Role-matrix enforcement tests (`p3-master-data-rbac.integration.test.ts`).

### P4 — Equipment register

#### Added

- Pure domain status derivation (`deriveEquipmentStatus` in `packages/domain/src/status.ts`) and RFC 4180 CSV formatter with formula-injection neutralization (`packages/domain/src/csv.ts`), reaching 100% line/branch/function/statement coverage across `@toolcare/domain`.
- Migration `20261226090000_p4_equipment_register`: `equipment` (code reserved forever across soft deletes; partial unique index on `(lower(manufacturer), lower(serial_number))` for active rows) and append-only `equipment_status_history` trigger.
- APIs (`/api/v1/equipment`, `[id]`, `[id]/history`, `export.csv`) and pages (`/equipment`, `/equipment/new`, `/equipment/[id]`, `/equipment/[id]/edit`).
- Tests for `AC-EQ-01..04`.

### P5 — Calibration management and investigations

#### Added

- Migration `20261226100000_p5_calibrations_investigations`: `certificates`, append-only `calibration_records` (`toolcare_app` granted `SELECT, INSERT` only + DB trigger rejecting `UPDATE`/`DELETE`/`TRUNCATE`), and `investigations` (delete/truncate blocked).
- Transactional calibration recording (`PASS`, `FAIL`, `CONDITIONAL_RESTRICTED_USE`), explicit `405 Method Not Allowed` (`Allow: GET`) on `PUT`/`PATCH`/`DELETE /api/v1/calibrations/[id]`, supersession workflow for corrections, and investigation decision workflow requiring `QA_MANAGER`/`ADMIN`/`SUPER_ADMIN` with re-authentication (`C-01`, `C-07`, `D-11`).
- Pages (`/equipment/[id]/calibrations/new`, `/calibrations/[id]`, `/calibrations/due`, `/investigations`, `/investigations/[id]`).
- Tests for `AC-CAL-01..07` and DB guard tests (`p5-calibration-guards.integration.test.ts`).

### P6 — Maintenance

#### Added

- Migration `20261226110000_p6_maintenance`: `maintenance_records` with DB trigger locking `COMPLETED` rows and blocking `DELETE`/`TRUNCATE`.
- Open `CORRECTIVE` maintenance derives `UNDER_MAINTENANCE`; `PREVENTIVE` does not change status (`AC-MNT-01..03`). Soft-deleting equipment is blocked while an investigation or maintenance record is open.
- APIs (`/api/v1/equipment/[id]/maintenance`, `/api/v1/maintenance/[id]`, `[id]/complete`) and pages (`/equipment/[id]/maintenance/new`, `/maintenance/[id]`).

### P7 — Certificates and private storage

#### Added

- Magic-byte and size validation rejecting SVG, HTML, and mismatched extensions (`file-validation.ts`).
- `StorageAdapter` interface and `LocalPrivateStorageAdapter` storing files under sharded UUIDv7 keys outside the web root (`storage.ts`, `D-06`).
- APIs: `POST/GET /api/v1/certificates`, `GET /api/v1/certificates/[id]/download` (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, logs `CERTIFICATE_DOWNLOADED`), `DELETE /api/v1/certificates/[id]` (logical withdrawal preserving the file on disk).
- `/documents` page and live integration across all 6 tabs of `/equipment/[id]`.
- Tests for `AC-CRT-01..05`.

### P8 — Dashboard, trends and reports

#### Added

- DB-computed APIs: `/api/v1/dashboard/summary`, `/api/v1/dashboard/trends`, `/api/v1/dashboard/departments`, `/api/v1/calibrations/due/export.csv`.
- `/dashboard` with zero values and empty state when no equipment exists, dynamic `"Calibration due soon (N days)"` KPI label (`C-08`), SVG status donut, and monthly stacked bar chart with accessible table toggle.
- `/reports` page and `AC-DSH-01..03` integration tests.

### P9 — Notifications and audit log viewer

#### Added

- Migration `20261226120000_p9_notifications`: `notifications` table with dedupe keys and retry/backoff state.
- Daily reminder job (`notifications-service.ts`) using `pg_try_advisory_lock`, dedupe keys, 3 retries with backoff (`1m/5m/15m`) → `FAILED`, and optional `ENABLE_SCHEDULER` startup hook (`instrumentation.ts`).
- Local no-Docker SMTP capture helper (`scripts/smtp-capture.mjs`) for verifying rendered email delivery without external services.
- Audit log viewer (`/admin/audit-logs`, `GET /api/v1/audit-logs`, `GET /api/v1/audit-logs/export.csv` requiring `SUPER_ADMIN` + re-auth); viewing audit logs emits `AUDIT_LOG_VIEWED`.
- Wrapped `/api/v1/health` in `defineApiRoute({ auth: 'public' }, ...)` so 100% of `/api/v1/**/route.ts` handlers use `defineApiRoute`.
- Tests for `AC-AUD-01`, `AC-AUD-02`, `AC-AUD-03`, and complete `AUTH §2.2` RBAC matrix across all 6 roles.

### P10 — Hardening, accessibility, performance and release readiness

#### Added

- Additional unit tests for `crypto.ts`, `csrf.ts`, `rate-limit.ts`, and `mailer.ts` (83/83 web unit tests passing).
- Integration coverage configuration in `apps/web/vitest.integration.config.ts` (`src/server/**` line coverage 81.11%).
- 5,000-equipment performance benchmark (`apps/web/src/server/p10-perf.integration.test.ts`): `/api/v1/equipment` P95 = 21.86 ms, `/api/v1/dashboard/summary` P95 = 120.55 ms.
- Backup and restore verification drill script (`scripts/backup-restore.ps1`), tested locally against `toolcare_dev` (`20261226T081502Z`).
- End-to-end Playwright workflow and axe-core WCAG 2.1 AA suite (`apps/web/e2e/workflows.spec.ts`) covering 375 px, 768 px, and 1280 px viewports and keyboard-only login, calibration recording, and logout (`AC-UI-01..03`).

#### Fixed

- Added accessible `aria-label` and 44×44 px mobile minimum touch target to the header account menu button (`top-bar-actions.tsx`).
- Added `role="region"`, `aria-label`, and `tabIndex={0}` to horizontally scrollable table wrappers across reports, due schedule, investigations, documents, equipment list, and audit logs.
- Added missing `icon={Gauge}` prop to the dashboard empty state.
- Scoped E2E alert assertion to avoid matching Next.js route announcer and added explicit `signOut()` step in the multi-role workflow test.
