<div align="center">
  <img src="apps/web/src/assets/brand/toolcare-logo.png" alt="ToolCare logo" width="340" />

# ToolCare — Know your equipment. Control your calibration.

A web platform for managing measuring instruments, calibration records, certificates, maintenance, and equipment status in manufacturing.

[![CI](https://github.com/Prasadboy-ux/toolcare/actions/workflows/ci.yml/badge.svg)](https://github.com/Prasadboy-ux/toolcare/actions/workflows/ci.yml)
[![License: Undecided](https://img.shields.io/badge/License-All%20Rights%20Reserved%20%28Pending%29-lightgrey)](LICENSE)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=next.js)
![TypeScript Strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss)
![PostgreSQL 16/17](https://img.shields.io/badge/PostgreSQL-16%20%2F%2017-4169E1?logo=postgresql)
![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma)

[Screenshots](#screenshots) · [V2 Upgrades](#whats-new-in-toolcare-v2-enterprise--isoiec-170252017) · [Key Features](#key-features) · [Architecture](#architecture-overview) · [Security](#security-highlights) · [Quick Start](#quick-start) · [Testing](#testing) · [Documentation](#documentation)

</div>

---

## Screenshots

Captured at `1280 px` from the local development build against a freshly migrated and seeded PostgreSQL database containing demo `@example.com` accounts and zero sample equipment rows.

| Sign in (`/login`)                                          | Dashboard empty state (`/dashboard`, `0` instruments)                                |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| ![Login screen](docs/screenshots/login.png)                 | ![Dashboard empty state with zero sample data](docs/screenshots/dashboard-empty.png) |
| _Invite-only authentication with zero public signup routes_ | _Live database metrics (`0` instruments, `n/a` rate, no placeholder charts)_         |

| Equipment register (`/equipment`)                                      | Admin users (`/admin/users`)                                             |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| ![Equipment register empty state](docs/screenshots/equipment-list.png) | ![Admin users list with demo accounts](docs/screenshots/admin-users.png) |
| _Filterable, sortable register with empty-state onboarding CTA_        | _6-role user roster showing server-managed accounts and MFA status_      |

---

## What's New in ToolCare V2 (Enterprise & ISO/IEC 17025:2017)

ToolCare has been upgraded into a 16-section **Enterprise Equipment, Calibration & Laboratory Quality Platform** with hardened security controls and structured support for **ISO/IEC 17025:2017**, **ILAC G24:2022**, and **JCGM 100:2008 (GUM) / ILAC P14**:

- **Enterprise Authentication & Session Hardening:** Split enterprise login experience with session-expired & clean-logout banners, `sanitizeRedirectPath()` open-redirect prevention, HMAC-SHA256-bound public auth CSRF (`__Host-toolcare_csrf` in HTTPS production), `TRUST_PROXY` + `TRUSTED_PROXY_HOPS` right-to-left IP extraction, non-DoS IP credential-stuffing blocking (`>=10` distinct failed accounts), session rotation & sibling revocation on password changes, and isolated `mfa_pending_secret_encrypted` TOTP enrollment with 5-attempt lockout on `MFA_PENDING` sessions.
- **Enterprise Administration Console (`/admin`):** Overview dashboard, User Directory + Account Activity + mandatory MFA enforcement (`enforce-mfa`) & session revocation, Roles & Permissions explorer (`/admin/roles`), Live Security Monitoring (`/admin/security`), Active Sessions Manager (`/admin/sessions`), Immutable Audit Logs (`/admin/audit-logs`), Master Data, and Settings & Backup/Maintenance Posture (`/admin/settings`).
- **ISO/IEC 17025:2017 Clause Traceability (`/compliance`):** 27-clause requirements register (`4.1`–`8.9`) initializing clauses to `NOT_IMPLEMENTED` or `NOT_APPLICABLE` (blocking `VERIFIED` status until supporting evidence and authorized verification sign-off exist), plus laboratory organizational scope (`laboratories`) and append-only impartiality / confidentiality records (`impartiality_records`).
- **Equipment Lifecycle, QR Labels & ILAC G24 (`/equipment/[id]`, `/calibrations/due`):** Extended metro specs (range, resolution, accuracy, custodian, workflow mode), offline SVG QR asset labels (`qrcode`), step-up reauth retirement workflow, ILAC G24:2022 interval review advisor (`interval_reviews`), monthly schedule timeline toggle, and multi-instrument bulk calibration planning (`/api/v1/calibrations/bulk-schedule`).
- **12-Stage Calibration Workflow & Intermediate Checks (`/calibrations/workflow`):** Configurable `OUTSOURCED`, `INTERNAL_CALIBRATION`, and `HYBRID` 12-stage state machine (`REQUESTED` through `NEXT_SCHEDULED`), structured technical observations (`measurement_observations`), and Clause `7.7` intermediate verification checks (`intermediate_checks`).
- **Metrological Traceability & Supplier Qualification (`/traceability`, `/suppliers`):** Visual multi-tier Equipment → Calibration → Provider → Certificate → Reference Standard → SI tree with 10 automated chain diagnostics (missing/withdrawn certs, expired accreditation, out-of-scope CMC bounds, expired standards, circular links) and step-up gated supplier qualification.
- **GUM / ILAC P14 Measurement Uncertainty (`/uncertainty`):** Pure numerical evaluation engine with SI dimension conversion, Type A/B components (`NORMAL`, `RECTANGULAR`, `TRIANGULAR`, `U_SHAPED`, `STUDENT_T`, `LOG_NORMAL`), Welch-Satterthwaite effective DOF, Student-$t$ coverage factor $k$, PostgreSQL lock triggers on `APPROVED` budgets, draft revision branching, and CSV/JSON exports.
- **Nonconforming Equipment, CAPA & Complaints (`/nonconformities`):** Automatic OOT quarantine, impact assessment, CAPA effectiveness verification gating prior to authorized release (`approval_records`), and customer complaints register.
- **Controlled Documents, Risks, Audits & Management Review (`/documents/controlled`, `/competency`, `/environment`, `/audits`, `/management-review`):** Versioned controlled documents with SHA-256 checksums, confidential access controls, immutable `APPROVED` revisions, personnel competency/authorization expiry tracking, environmental zone limits & excursion logs, risk register, internal audit schedules, and management reviews.
- **Accessibility & Frontend Reliability:** Remediated React `#418` hydration edge cases, fixed ARIA matrix semantics and keyboard-focusable scrollable tables (`tabIndex={0}` + `role="region"`), enforced deterministic locale/timezone formatting, and verified multi-viewport layouts (`375px`, `768px`, `1280px`) with `@axe-core/playwright`.

---

## Key features

- **Deterministic equipment register:** Create, edit, filter, search, sort, and soft-delete measuring instruments while keeping `equipment_code` permanently reserved and deriving operational status from database records (`AVAILABLE`, `CALIBRATION_DUE`, `OVERDUE`, `UNDER_MAINTENANCE`, `OUT_OF_SERVICE`, plus explicit conditional restriction flags).
- **Append-only calibration history:** Record `PASS`, `FAIL`, and `CONDITIONAL_RESTRICTED_USE` calibrations via `POST` only (`PUT`/`PATCH`/`DELETE` return `405`); corrections create explicit superseding records while database triggers and `toolcare_app` privileges block historical edits or deletions.
- **Automated failure investigations & QA release:** `FAIL` and `CONDITIONAL_RESTRICTED_USE` calibrations open an investigation workflow; release requires `QA_MANAGER`, `ADMIN`, or `SUPER_ADMIN` approval with step-up password re-authentication.
- **Corrective & preventive maintenance:** Open `CORRECTIVE` maintenance derives `UNDER_MAINTENANCE`; `PREVENTIVE` work preserves calibration schedule state; completed maintenance rows are locked at the database level.
- **Private certificate storage:** Uploads verify magic bytes and size limits (PDF, JPEG, PNG, blocking SVG/HTML) into sharded UUIDv7 storage outside `public/`, and authorized downloads enforce `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store` without mutating equipment status or results.
- **Compile-time & server-enforced RBAC (6 roles):** `SUPER_ADMIN`, `ADMIN`, `QA_MANAGER`, `QA_ENGINEER`, `TECHNICIAN`, and `VIEWER` enforced server-side on every endpoint via `defineApiRoute()`.
- **Mandatory administrator TOTP MFA & re-authentication:** `ADMIN` and `SUPER_ADMIN` require TOTP enrollment with recovery codes; sensitive user, settings, and QA release operations require step-up password confirmation.
- **Audit trail, live dashboard & CSV export:** Immutable `audit_logs`, DB-computed KPIs and multi-month calibration trends, advisory-locked notification scheduler, and formula-safe RFC 4180 CSV exports (`equipment`, `calibrations/due`, and `SUPER_ADMIN`-only `audit-logs`).
- **Additional capabilities (Planned):** Bulk CSV import, automated IoT environmental polling, Indonesian UI, and multi-site features remain planned in the [Roadmap](#roadmap).

<details>
<summary><strong>Status derivation precedence (6 deterministic levels in <code>deriveEquipmentStatus</code>)</strong></summary>

1. `OUT_OF_SERVICE` — open `FAIL`-triggered investigation, unreleased `FAIL` calibration, or closed `KEEP_OUT_OF_SERVICE` / `RECALIBRATE_REQUIRED` / `DISPOSE` decision without a newer `PASS`.
2. `UNDER_MAINTENANCE` — open `CORRECTIVE` maintenance record (`PREVENTIVE` does not alter availability).
3. `OVERDUE` — `calibrationRequired` and `nextDueDate < todayLocal` in `APP_TIME_ZONE`.
4. `CALIBRATION_DUE` — `calibrationRequired` and remaining days `<= calibrationDueWindowDays` (default `14`, configurable in settings).
5. `AVAILABLE` (`restricted: true`) — active `CONDITIONAL_RESTRICTED_USE` or `RELEASE_RESTRICTED` decision (always rendered with an explicit restriction warning, never plain `Available`).
6. `AVAILABLE` (`restricted: false`) — otherwise in schedule and clear for normal use.

</details>

---

## Architecture overview

ToolCare is a **modular monolith** in a pnpm workspace ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)):

- `apps/web` serves Next.js 16 App Router UI pages, `/api/v1` route handlers, request-level CSP/CSRF/request-ID middleware (`proxy.ts`), and transactional domain services.
- `@toolcare/domain` encapsulates pure business rules (`deriveEquipmentStatus`, compile-time exhaustive 6-role RBAC matrix, date/time-zone math, password/lockout rules, RFC 4180 CSV escaping) with zero database or network I/O.
- `@toolcare/db` owns Prisma 7 schema/client generation, PostgreSQL migrations, triggers, and development seed scripts using split `toolcare_migrator` (DDL) and `toolcare_app` (least-privilege DML) roles.

```mermaid
flowchart LR
  Browser["Browser (375 / 768 / 1280 px)"] --> Proxy["proxy.ts (CSP Nonce · Double-Submit CSRF · Request ID)"]
  Proxy --> API["apps/web (/api/v1 defineApiRoute · Zod · Services)"]
  API --> Domain["@toolcare/domain (Status · RBAC · Dates · CSV)"]
  API --> DbPkg["@toolcare/db (Prisma 7 Client · Migrations)"]
  DbPkg --> PG["PostgreSQL 16 / 17 (Immutable Triggers · Split Roles)"]
  API --> Storage["Private StorageAdapter (STORAGE_PATH outside public/)"]
  API --> SMTP["SMTP Mailer / scripts/smtp-capture.mjs"]
```

<details>
<summary><strong>Calibration & investigation workflow diagram</strong></summary>

```mermaid
flowchart LR
  Pass["PASS Calibration"] -->|"Update due date"| Avail["AVAILABLE"]
  Cond["CONDITIONAL_RESTRICTED_USE"] -->|"Open Investigation"| Rest["Restricted Use Flag"]
  Fail["FAIL Calibration"] -->|"Open Investigation"| OOS["OUT_OF_SERVICE"]
  Rest -->|"QA_MANAGER+ Re-Auth"| Decision["Investigation Decision"]
  OOS -->|"QA_MANAGER+ Re-Auth"| Decision
  Decision -->|"RELEASE_UNRESTRICTED / PASS"| Avail
  Decision -->|"RELEASE_RESTRICTED"| Rest
  Decision -->|"KEEP_OUT_OF_SERVICE / DISPOSE"| OOS
```

</details>

---

## Tech stack

| Layer                   | Technology                                                                                                 |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| Framework & Language    | Next.js 16 (App Router), TypeScript (strict mode)                                                          |
| Styling & Typography    | Tailwind CSS 4, `@fontsource-variable/inter`                                                               |
| Database & ORM          | PostgreSQL 17 (local development), PostgreSQL 16 (CI & `docker-compose.yml`), Prisma 7                     |
| Auth & Validation       | Auth.js (`next-auth`) credential verification + first-party DB sessions, `@node-rs/argon2`, `otpauth`, Zod |
| Testing & Observability | Vitest, Playwright + `@axe-core/playwright`, `pino` structured redacting logger                            |

---

## Security highlights

| Control                         | Enforcement Mechanism                                                                                                               | Verification Proof                                     |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Immutable audit & calibrations  | `BEFORE UPDATE / DELETE / TRUNCATE` PostgreSQL triggers + `toolcare_app` role restricted to `SELECT, INSERT`                        | `audit-immutability`, `p5-calibration-guards` DB tests |
| Server-side RBAC on every route | Every `/api/v1` endpoint wrapped in `defineApiRoute()` with permission policy checks and Zod schema validation                      | `p9-rbac-complete` & `p3-master-data-rbac` suites      |
| No public self-registration     | Accounts provisioned strictly by `ADMIN` / `SUPER_ADMIN`; signup/register paths absent (HTTP `404`)                                 | `security.spec.ts` (`AC-AUTH-10` route probes)         |
| Passwords & session tokens      | Argon2id password hashing; 256-bit opaque session & one-time tokens stored solely as SHA-256 hashes (`HttpOnly`, `SameSite=Strict`) | `p2-auth-adm`, `crypto.test.ts`                        |
| Generic auth & lockout messages | Failed login, unknown users, and password resets return generic non-enumerating errors (`Invalid credentials`)                      | `p2-auth-adm.integration.test.ts`, `lockout.test.ts`   |
| Protected certificate files     | Magic-byte sniffing + size bounds stored under sharded UUIDv7 keys outside `public/`; downloaded with `nosniff`                     | `p7-certificates`, `workflows.spec.ts`                 |

See [docs/SECURITY_REQUIREMENTS.md](docs/SECURITY_REQUIREMENTS.md) and [docs/CODE_REVIEW.md](docs/CODE_REVIEW.md) for full details.

---

## Quick start

### Prerequisites

- **Node.js:** `>=22` (CI runs Node 24)
- **Package manager:** `pnpm@11.20.0`
- **PostgreSQL:** PostgreSQL 17 locally on Windows (`scripts/local-db.ps1`) or Docker PostgreSQL 16 (`docker-compose.yml`)

### Local setup (Windows, no Docker)

1. Install workspace dependencies:

```powershell
pnpm install
```

2. Initialize and start the repository-local PostgreSQL 17 cluster (`127.0.0.1:54329`) and generate `.env` from placeholders (or copy `.env.example` to `.env` for Docker/external Postgres):

```powershell
pnpm db:local init
pnpm db:local start
```

3. Generate the Prisma client, deploy migrations, seed development RBAC/accounts (`0` equipment rows), and ensure brand crops exist:

```powershell
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:seed
pnpm brand:prepare
```

4. Start the local development server (`http://localhost:3000`):

```powershell
pnpm dev
```

<details>
<summary><strong>Seeded development accounts, local SMTP capture, backup drill, and Docker alternative</strong></summary>

- **Demo seed accounts (`packages/db/src/seed.ts`, dev only):** `superadmin@example.com` (`SUPER_ADMIN`), `admin@example.com` (`ADMIN`), `qamanager@example.com` (`QA_MANAGER`), `qaengineer@example.com` (`QA_ENGINEER`), `technician@example.com` (`TECHNICIAN`), `viewer@example.com` (`VIEWER`). Password reads `DEV_SEED_PASSWORD` (dev fallback documented in `seed.ts`). Mandatory MFA applies to `SUPER_ADMIN` and `ADMIN` upon interactive login. Never use seeded credentials outside local development/testing.
- **Local SMTP capture (no Docker):** `node scripts/smtp-capture.mjs` listens on `127.0.0.1:1025` and exposes captured JSON messages at `http://127.0.0.1:8025/api/v1/messages`.
- **Backup & restore verification drill (Windows):** `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/backup-restore.ps1` dumps `toolcare_dev`, writes a SHA-256 manifest, restores into a temporary database, checks row counts and `audit_logs_id_seq`, and cleans up.
- **Docker Compose:** [docker-compose.yml](docker-compose.yml) defines PostgreSQL 16 and Mailpit (initialize roles once via [infra/db/init-roles.sql](infra/db/init-roles.sql); Docker was not exercised on the local Windows machine).

</details>

### Package scripts

| Script                        | Description                                                              |
| ----------------------------- | ------------------------------------------------------------------------ |
| `pnpm dev`                    | Run the Next.js development server                                       |
| `pnpm build`                  | Build the production `@toolcare/web` bundle                              |
| `pnpm start`                  | Start the built production Next.js server                                |
| `pnpm lint`                   | Run ESLint across workspace packages                                     |
| `pnpm typecheck`              | Generate Next types and run TypeScript checks across packages            |
| `pnpm test`, `pnpm test:unit` | Run Vitest unit suites across `@toolcare/domain`, `@toolcare/db`, `web`  |
| `pnpm test:integration`       | Run PostgreSQL integration suites (`@toolcare/db` then `@toolcare/web`)  |
| `pnpm test:integration:db`    | Run `@toolcare/db` schema, trigger, and role integration tests           |
| `pnpm test:integration:web`   | Run `@toolcare/web` API, auth, RBAC, and service integration tests       |
| `pnpm test:e2e`               | Run Playwright and axe-core end-to-end tests against a built server      |
| `pnpm format`                 | Format workspace files with Prettier                                     |
| `pnpm format:check`           | Verify formatting without writing files                                  |
| `pnpm db:generate`            | Generate the Prisma 7 client                                             |
| `pnpm db:migrate`             | Create and apply a development Prisma migration                          |
| `pnpm db:migrate:deploy`      | Apply pending Prisma migrations to the configured database               |
| `pnpm db:seed`                | Seed RBAC roles, settings, demo departments, and demo accounts           |
| `pnpm db:status`              | Show Prisma migration status                                             |
| `pnpm db:local`               | Manage the local PostgreSQL 17 cluster (`init`, `start`, `stop`, `with`) |
| `pnpm brand:prepare`          | Crop source logos in `assets/logo/` into `apps/web/src/assets/brand/`    |

---

## Testing

| Suite             | What it covers                                                                                                   | Command                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Unit tests        | Domain rules (status, RBAC, GUM uncertainty, traceability, ILAC G24, dates, CSV) + web security/storage/CSRF     | `pnpm test:unit`                                                 |
| DB integration    | Append-only triggers, `toolcare_app` least privilege, approved doc/uncertainty locks, last-`SUPER_ADMIN` SQL     | `pnpm test:integration:db`                                       |
| Web integration   | All `/api/v1` endpoints, auth, MFA, credential stuffing, RBAC matrix, ISO 17025 flows, `5,000`-row P95 benchmark | `pnpm test:integration:web`                                      |
| Full integration  | Combined `@toolcare/db` and `@toolcare/web` PostgreSQL integration suite                                         | `pnpm test:integration`                                          |
| End-to-end & a11y | Playwright V1 & V2 auth, Admin, ISO 17025 modules, workflows, and axe-core WCAG 2.1 AA at `375/768/1280 px`      | `pnpm test:e2e`                                                  |
| Static checks     | Prettier formatting, ESLint rules (including raw-SQL ban), TypeScript strict build (`--webpack` supported)       | `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` |

---

## Project structure

```text
tool-care/
├── apps/web/         Next.js 16 App Router UI, /api/v1 handlers, server services, Playwright E2E
├── packages/domain/  Pure TypeScript domain rules (status, RBAC, dates, CSV, lockout, password)
├── packages/db/      Prisma 7 schema, SQL migrations, DB seed, DB integration tests
├── docs/             Specification documents, screenshots, code review, and repository audit
├── assets/logo/      Original high-resolution source brand logos
├── infra/db/         PostgreSQL role initialization SQL (toolcare_migrator, toolcare_app)
├── scripts/          Local PostgreSQL helper, local SMTP capture, and backup/restore drill script
└── .github/          GitHub Actions CI verification workflow
```

---

## Documentation

Engineering decisions and per-phase change records are maintained in [CHANGELOG.md](CHANGELOG.md) and [IMPLEMENTATION_NOTES.md](IMPLEMENTATION_NOTES.md). Full documentation under `docs/`:

| Area                                                                | Documents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Product & Discovery                                                 | [PRD.md](docs/PRD.md), [BRD.md](docs/BRD.md), [MRD.md](docs/MRD.md), [COMPETITIVE_ANALYSIS.md](docs/COMPETITIVE_ANALYSIS.md), [USER_PERSONAS.md](docs/USER_PERSONAS.md), [USER_JOURNEYS.md](docs/USER_JOURNEYS.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Architecture & Contracts                                            | [TRD.md](docs/TRD.md), [ARCHITECTURE.md](docs/ARCHITECTURE.md), [DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md), [API_SPECIFICATION.md](docs/API_SPECIFICATION.md), [FILE_STORAGE_DESIGN.md](docs/FILE_STORAGE_DESIGN.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Security & Audit                                                    | [AUTHENTICATION_AUTHORIZATION.md](docs/AUTHENTICATION_AUTHORIZATION.md), [SECURITY_REQUIREMENTS.md](docs/SECURITY_REQUIREMENTS.md), [AUDIT_LOG_DESIGN.md](docs/AUDIT_LOG_DESIGN.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| UI/UX & Features                                                    | [DESIGN_SPECIFICATION.md](docs/DESIGN_SPECIFICATION.md), [UI_UX_GUIDELINES.md](docs/UI_UX_GUIDELINES.md), [PAGE_INVENTORY.md](docs/PAGE_INVENTORY.md), [DASHBOARD_DESIGN.md](docs/DASHBOARD_DESIGN.md), [NOTIFICATION_DESIGN.md](docs/NOTIFICATION_DESIGN.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Planning & Delivery                                                 | [DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md), [IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md), [FEATURE_ROADMAP.md](docs/FEATURE_ROADMAP.md), [DOCUMENTATION_REVIEW.md](docs/DOCUMENTATION_REVIEW.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Quality, Ops & Release                                              | [TEST_PLAN.md](docs/TEST_PLAN.md), [UAT_PLAN.md](docs/UAT_PLAN.md), [DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md), [BACKUP_RECOVERY_PLAN.md](docs/BACKUP_RECOVERY_PLAN.md), [RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md), [RISK_REGISTER.md](docs/RISK_REGISTER.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Canonical Audit Reports (Current)                                   | **[REMEDIATION_TRACKER.md](REMEDIATION_TRACKER.md)**, **[ISO_IEC_17025_2017_GAP_ANALYSIS.md](ISO_IEC_17025_2017_GAP_ANALYSIS.md)**, **[TOOLCARE_FULL_SYSTEM_AUDIT.md](TOOLCARE_FULL_SYSTEM_AUDIT.md)**, **[SECURITY_AUDIT.md](SECURITY_AUDIT.md)**, **[TEST_EXECUTION_REPORT.md](TEST_EXECUTION_REPORT.md)**, **[CALIBRATION_WORKFLOW_TEST_REPORT.md](CALIBRATION_WORKFLOW_TEST_REPORT.md)**                                                                                                                                                                                                                                                                                                                                                                                                     |
| Audits & Reviews                                                    | [CODE_REVIEW.md](docs/CODE_REVIEW.md), [REPO_AUDIT.md](docs/REPO_AUDIT.md), [BACKEND_DATABASE_AUDIT.md](BACKEND_DATABASE_AUDIT.md), [FRONTEND_UX_AUDIT.md](FRONTEND_UX_AUDIT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Historical V2 Archives (Superseded by Canonical Reports)            | [FRONTEND_UPGRADE_REPORT.md](FRONTEND_UPGRADE_REPORT.md), [SECURITY_AUDIT_REPORT.md](SECURITY_AUDIT_REPORT.md), [AUTHENTICATION_HARDENING_REPORT.md](AUTHENTICATION_HARDENING_REPORT.md), [ADMIN_SECURITY_REPORT.md](ADMIN_SECURITY_REPORT.md), [VULNERABILITY_REMEDIATION_REPORT.md](VULNERABILITY_REMEDIATION_REPORT.md), [TEST_RESULTS.md](TEST_RESULTS.md), [FINAL_PRODUCTION_READINESS_REPORT.md](FINAL_PRODUCTION_READINESS_REPORT.md)                                                                                                                                                                                                                                                                                                                                                     |
| Historical ISO/IEC 17025 Archives (Superseded by Canonical Reports) | [TOOLCARE_ISO17025_BASELINE_AUDIT.md](TOOLCARE_ISO17025_BASELINE_AUDIT.md), [TOOLCARE_ISO17025_REQUIREMENTS_REGISTER.md](TOOLCARE_ISO17025_REQUIREMENTS_REGISTER.md), [TOOLCARE_ISO17025_TRACEABILITY_MATRIX.md](TOOLCARE_ISO17025_TRACEABILITY_MATRIX.md), [TOOLCARE_CALIBRATION_WORKFLOW.md](TOOLCARE_CALIBRATION_WORKFLOW.md), [TOOLCARE_METROLOGICAL_TRACEABILITY_REPORT.md](TOOLCARE_METROLOGICAL_TRACEABILITY_REPORT.md), [TOOLCARE_UNCERTAINTY_VALIDATION_REPORT.md](TOOLCARE_UNCERTAINTY_VALIDATION_REPORT.md), [TOOLCARE_SECURITY_AUDIT.md](TOOLCARE_SECURITY_AUDIT.md), [TOOLCARE_TEST_RESULTS.md](TOOLCARE_TEST_RESULTS.md), [TOOLCARE_DATABASE_MIGRATION_REPORT.md](TOOLCARE_DATABASE_MIGRATION_REPORT.md), [TOOLCARE_FINAL_READINESS_REPORT.md](TOOLCARE_FINAL_READINESS_REPORT.md) |

---

## Roadmap

Items below are **Planned** (from [docs/FEATURE_ROADMAP.md](docs/FEATURE_ROADMAP.md)):

- **V2 Delivered:** Mandatory admin MFA & enterprise security console, 12-stage calibration workflow, metrological traceability tree, GUM uncertainty budgets, nonconformity/CAPA/complaints workflows, supplier qualification, competency & environmental monitoring, controlled documents, QR identification labels, ILAC G24 interval advisor, and ISO/IEC 17025 clause register.
- **Upcoming (Planned):** Bulk CSV equipment import with validation preview, multi-page customer PDF certificate templating, automated environmental IoT sensor ingestion, Indonesian language UI, and multi-site tenancy.

---

## Status

This project is in local development. It has not been deployed to a production environment. Production use requires the owner actions in [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md), including a staging environment, TLS configuration, and an independent security review.

---

## Compliance note

ToolCare supports record-keeping workflows relevant to ISO 9001:2015, IATF 16949:2016 and ISO/IEC 17025 practices. It does not by itself make an organization compliant or accredited.

---

## Author and contact

- **Name:** `[Owner Name]`
- **LinkedIn:** `<LinkedIn URL>`
- **Email:** `<email@example.com>`

---

## License

All rights reserved. License to be decided by the owner — see [LICENSE](LICENSE).
