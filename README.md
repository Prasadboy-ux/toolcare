# ToolCare — Know your equipment. Control your calibration.

A web platform for managing measuring instruments, calibration records, certificates, maintenance, and equipment status in manufacturing.

[![CI](https://github.com/Prasadboy-ux/toolcare/actions/workflows/ci.yml/badge.svg)](https://github.com/Prasadboy-ux/toolcare/actions/workflows/ci.yml)
[![License: Undecided](https://img.shields.io/badge/License-All%20Rights%20Reserved%20%28Pending%29-lightgrey)](LICENSE)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss)
![PostgreSQL 16/17](https://img.shields.io/badge/PostgreSQL-16%20%2F%2017-4169E1?logo=postgresql)
![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma)

<p align="center">
  <img src="apps/web/src/assets/brand/toolcare-logo.png" alt="ToolCare logo" width="320" />
</p>

## Screenshots

Captured at `1280 px` from the local development build against a freshly migrated and seeded database containing demo accounts and zero sample equipment rows.

| Sign in (`/login`)                                                     | Dashboard empty state (`/dashboard`, `0` instruments)                                |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| ![Login screen](docs/screenshots/login.png)                            | ![Dashboard empty state with zero sample data](docs/screenshots/dashboard-empty.png) |
| **Equipment register (`/equipment`)**                                  | **Admin users (`/admin/users`)**                                                     |
| ![Equipment register empty state](docs/screenshots/equipment-list.png) | ![Admin users list with demo accounts](docs/screenshots/admin-users.png)             |

## Key features

- **Equipment register:** Create, edit, filter, search, sort, and soft-delete instruments while keeping `equipment_code` permanently reserved and deriving status purely from DB records (`AVAILABLE`, `CALIBRATION_DUE`, `OVERDUE`, `UNDER_MAINTENANCE`, `OUT_OF_SERVICE`, plus visible restriction flags).
- **Append-only calibration recording:** Record `PASS`, `FAIL`, and `CONDITIONAL_RESTRICTED_USE` calibrations (`POST` only; corrections supersede prior records via explicit supersession while updates/deletes are blocked by code and DB permissions).
- **Investigations on failure or conditional results:** `FAIL` and `CONDITIONAL_RESTRICTED_USE` results automatically open an investigation requiring step-up re-authenticated review (`QA_MANAGER`, `ADMIN`, or `SUPER_ADMIN`) before release.
- **Corrective and preventive maintenance:** Open corrective work derives `UNDER_MAINTENANCE`; preventive work keeps normal schedule status; completed maintenance rows are locked at the database level.
- **Certificate upload and protected downloads:** Magic-byte and file-size validation (PDF, JPEG, PNG), sharded UUIDv7 storage outside `public/`, and authorized downloads with `attachment`, `nosniff`, and `no-store` headers; certificate uploads never alter equipment status or results.
- **Role-based access control (6 roles):** `SUPER_ADMIN`, `ADMIN`, `QA_MANAGER`, `QA_ENGINEER`, `TECHNICIAN`, and `VIEWER` enforced in server services (`defineApiRoute`).
- **TOTP MFA for administrators:** Mandatory TOTP enrollment and recovery codes for `ADMIN` and `SUPER_ADMIN` accounts (optional for other roles), plus step-up re-authentication for sensitive operations.
- **Audit trail, dashboard, and CSV export:** Trigger-protected append-only `audit_logs`, DB-computed KPI summary and trend views, due-date notification scheduler, and RFC 4180 CSV exports (`equipment`, `calibrations/due`, and `SUPER_ADMIN`-only `audit-logs`).
- **Additional capabilities (Planned):** PDF reports, CSV bulk import, calibration calendar, Indonesian UI, and multi-site features remain planned in the [Roadmap](#roadmap).

## Architecture overview

ToolCare is structured as a modular monolith in a pnpm workspace: Next.js handles App Router pages, route handlers, auth/CSRF middleware, and domain service orchestration; pure status, date, RBAC, password, lockout, and CSV rules live in `@toolcare/domain`; Prisma 7, PostgreSQL migrations, and role-scoped database clients live in `@toolcare/db`; and certificates are saved through a `StorageAdapter` to private local storage outside the web root. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```mermaid
flowchart LR
  Browser["Browser (Desktop / Tablet / Mobile)"] --> Web["apps/web (Next.js App Router, /api/v1, Services)"]
  Web --> Domain["packages/domain (Pure Status, RBAC, Dates, CSV)"]
  Web --> DbPkg["packages/db (Prisma 7 Client & Migrations)"]
  DbPkg --> PG["PostgreSQL 16 / 17 (Least-Privilege App Role)"]
  Web --> Storage["Private File Storage (STORAGE_PATH)"]
  Web --> SMTP["SMTP Adapter / scripts/smtp-capture.mjs"]
```

## Tech stack

- **Framework & language:** Next.js 16 (App Router) and TypeScript (strict mode)
- **Styling:** Tailwind CSS 4 with Inter font tokens
- **Database & ORM:** PostgreSQL 17 locally / PostgreSQL 16 in CI & `docker-compose.yml`, Prisma 7
- **Authentication & validation:** Auth.js (`next-auth`) credentials verification paired with first-party DB sessions, Zod schemas
- **Testing & logging:** Vitest, Playwright (with `@axe-core/playwright`), and `pino` structured logging

## Security highlights

- **Database-enforced append-only audit log:** Triggers on `audit_logs` and `calibration_records` reject `UPDATE`, `DELETE`, and `TRUNCATE`; the runtime `toolcare_app` DB role holds no DDL privileges.
- **Server-side authorization on every endpoint:** Every route handler wraps `defineApiRoute()` with explicit role/permission policies and Zod input validation.
- **No public registration:** Accounts are provisioned by administrators (`ADMIN`/`SUPER_ADMIN`), and registration endpoints are absent (`/register` and `/signup` return 404).
- **Argon2id passwords & hashed session tokens:** Passwords use Argon2id; opaque 256-bit session tokens and single-use reset/activation tokens are stored only as SHA-256 hashes in PostgreSQL (`HttpOnly`, `SameSite=Strict`, idle/absolute expiry).
- **Generic login and reset responses:** Authentication failures and password-reset requests avoid account enumeration and genericize error messages (`Invalid credentials`).

See [docs/SECURITY_REQUIREMENTS.md](docs/SECURITY_REQUIREMENTS.md) for the complete specification.

## Quick start

### Prerequisites

- **Node.js:** `>=22` (CI runs Node 24)
- **Package manager:** `pnpm@11.20.0`
- **Database:** PostgreSQL 17 local install (via `scripts/local-db.ps1` on Windows) or Docker + PostgreSQL 16 (`docker-compose.yml`)

### Local setup (Windows, no Docker)

1. Install dependencies:

```powershell
pnpm install
```

2. Create and start the private repository-local PostgreSQL 17 cluster (`127.0.0.1:54329`) and generate `.env` from placeholders (or copy `.env.example` to `.env` if using Docker/external Postgres):

```powershell
pnpm db:local init
pnpm db:local start
```

3. Generate the Prisma client, apply migrations, seed development RBAC/users (0 equipment rows), and prepare brand assets if missing:

```powershell
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:seed
pnpm brand:prepare
```

4. Start the development server (`http://localhost:3000`):

```powershell
pnpm dev
```

Development seed credentials use fictional `@example.com` addresses (`superadmin@example.com`, `admin@example.com`, `qamanager@example.com`, `qaengineer@example.com`, `technician@example.com`, `viewer@example.com`) with password from `DEV_SEED_PASSWORD` in `packages/db/src/seed.ts`. Never use seeded credentials in deployed environments. Docker users can use [docker-compose.yml](docker-compose.yml) with [infra/db/init-roles.sql](infra/db/init-roles.sql) (PostgreSQL 16 + Mailpit; Docker was not exercised on the local Windows machine).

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

## Testing

| Suite             | What it covers                                                                                     | Command                                                          |
| ----------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Unit tests        | Pure status derivation, RBAC matrix, dates, CSV escaping, lockout, password checks, CSRF, storage  | `pnpm test:unit`                                                 |
| DB integration    | Append-only triggers, `toolcare_app` least privilege, last-`SUPER_ADMIN` SQL trigger, schema rules | `pnpm test:integration:db`                                       |
| Web integration   | All `/api/v1` endpoints, auth, MFA, re-auth, calibrations, maintenance, uploads, CSV, P95 queries  | `pnpm test:integration:web`                                      |
| Full integration  | Combined `@toolcare/db` and `@toolcare/web` PostgreSQL integration suite                           | `pnpm test:integration`                                          |
| End-to-end & a11y | Playwright workflows, keyboard focus, headers, and axe-core checks at `375`, `768`, and `1280 px`  | `pnpm test:e2e`                                                  |
| Static checks     | Prettier formatting, ESLint rules (including raw-SQL ban), TypeScript strict build                 | `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` |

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

## Documentation

Engineering decisions and per-phase change records are maintained in [CHANGELOG.md](CHANGELOG.md) and [IMPLEMENTATION_NOTES.md](IMPLEMENTATION_NOTES.md). Full documentation under `docs/`:

| Area                     | Documents                                                                                                                                                                                                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product & Discovery      | [PRD.md](docs/PRD.md), [BRD.md](docs/BRD.md), [MRD.md](docs/MRD.md), [COMPETITIVE_ANALYSIS.md](docs/COMPETITIVE_ANALYSIS.md), [USER_PERSONAS.md](docs/USER_PERSONAS.md), [USER_JOURNEYS.md](docs/USER_JOURNEYS.md)                                                         |
| Architecture & Contracts | [TRD.md](docs/TRD.md), [ARCHITECTURE.md](docs/ARCHITECTURE.md), [DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md), [API_SPECIFICATION.md](docs/API_SPECIFICATION.md), [FILE_STORAGE_DESIGN.md](docs/FILE_STORAGE_DESIGN.md)                                                    |
| Security & Audit         | [AUTHENTICATION_AUTHORIZATION.md](docs/AUTHENTICATION_AUTHORIZATION.md), [SECURITY_REQUIREMENTS.md](docs/SECURITY_REQUIREMENTS.md), [AUDIT_LOG_DESIGN.md](docs/AUDIT_LOG_DESIGN.md)                                                                                        |
| UI/UX & Features         | [DESIGN_SPECIFICATION.md](docs/DESIGN_SPECIFICATION.md), [UI_UX_GUIDELINES.md](docs/UI_UX_GUIDELINES.md), [PAGE_INVENTORY.md](docs/PAGE_INVENTORY.md), [DASHBOARD_DESIGN.md](docs/DASHBOARD_DESIGN.md), [NOTIFICATION_DESIGN.md](docs/NOTIFICATION_DESIGN.md)              |
| Planning & Delivery      | [DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md), [IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md), [FEATURE_ROADMAP.md](docs/FEATURE_ROADMAP.md), [DOCUMENTATION_REVIEW.md](docs/DOCUMENTATION_REVIEW.md)                                                       |
| Quality, Ops & Release   | [TEST_PLAN.md](docs/TEST_PLAN.md), [UAT_PLAN.md](docs/UAT_PLAN.md), [DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md), [BACKUP_RECOVERY_PLAN.md](docs/BACKUP_RECOVERY_PLAN.md), [RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md), [RISK_REGISTER.md](docs/RISK_REGISTER.md) |
| Audits & Reviews         | [CODE_REVIEW.md](docs/CODE_REVIEW.md), [REPO_AUDIT.md](docs/REPO_AUDIT.md)                                                                                                                                                                                                 |

## Roadmap

Items below are **Planned** (from [docs/FEATURE_ROADMAP.md](docs/FEATURE_ROADMAP.md)):

- **V1.1 (Planned):** PDF certificate register and status reports, optional TOTP MFA across remaining roles where not yet enabled, bulk CSV equipment import with validation preview, calibration calendar view.
- **V1.2 (Planned):** Indonesian language UI, approval-step investigations, general equipment attachments (manuals, photos), notification digests.
- **Future (Planned):** Machine/factory asset management, batch traceability, external calibration provider integrations, multi-site tenancy, native mobile apps, barcode/QR label generation.

## Status

This project is in local development. It has not been deployed to a production environment. Production use requires the owner actions in [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md), including a staging environment, TLS configuration, and an independent security review.

## Compliance note

ToolCare supports record-keeping workflows relevant to ISO 9001:2015, IATF 16949:2016 and ISO/IEC 17025 practices. It does not by itself make an organization compliant or accredited.

## Author and contact

- **Name:** `[Owner Name]`
- **LinkedIn:** `<LinkedIn URL>`
- **Email:** `<email@example.com>`

## License

All rights reserved. License to be decided by the owner — see [LICENSE](LICENSE).
