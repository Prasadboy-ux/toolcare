<p align="center">
  <img src="apps/web/src/assets/brand/toolcare-logo.png" alt="ToolCare — Know your equipment. Control your calibration." width="420" />
</p>

<h1 align="center">ToolCare</h1>

<p align="center">
  <strong>Know your equipment. Control your calibration.</strong>
</p>

<p align="center">
  <a href="https://github.com/Prasadboy-ux/toolcare/actions/workflows/ci.yml"><img src="https://github.com/Prasadboy-ux/toolcare/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-000000?logo=next.js" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/PostgreSQL-16%2B-4169E1?logo=postgresql" alt="PostgreSQL 16+" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript" alt="TypeScript strict" />
</p>

ToolCare is a secure enterprise web application for manufacturing companies to manage measuring instruments, calibration records, certificates, maintenance, and equipment status. It is a record-keeping tool: it does not make a company compliant with, or accredited to, any standard.

**At a glance:** 33 App Router pages · 55 API route handlers · 7 phased PostgreSQL migrations · 29 specification docs · Vitest unit/integration tests + Playwright/axe-core E2E tests.

**Status:** Phases P1–P10 implemented and verified locally, plus Part A & B debugging and UI/UX polish (pending remote CI, staging environment verification, penetration test, UAT, and owner/QA Manager sign-off). See [CHANGELOG.md](CHANGELOG.md), [IMPLEMENTATION_NOTES.md](IMPLEMENTATION_NOTES.md), and [RELEASE_CHECKLIST.md](assets/docs/RELEASE_CHECKLIST.md).

## Why I built ToolCare

In manufacturing environments, measuring instruments (calipers, micrometers, gauges, test benches) are often tracked across scattered spreadsheets, shared folders, and paper binders. That makes it easy for overdue tools to stay in service, for calibration certificates to get detached from the instruments they belong to, or for restricted/failed equipment to slip back onto the shop floor without an explicit quality review.

I built ToolCare to replace those ad-hoc workflows with a single, structured, traceable system where:

- Every instrument has one deterministic, derived status computed from real database records — never hidden behind stale manual flags.
- Calibration history is append-only so past results are never silently overwritten or deleted.
- Out-of-tolerance (`FAIL`) and conditional (`CONDITIONAL_RESTRICTED_USE`) results automatically open an Investigation requiring explicit `QA_MANAGER` or `ADMIN` release before returning to normal use.
- Certificates, maintenance logs, reminders, and every sensitive action are tied together with strict server-side access control and immutable audit logs.

## Key capabilities

- **Deterministic equipment status:** A single pure domain function computes `AVAILABLE`, `CALIBRATION_DUE`, `OVERDUE`, `UNDER_MAINTENANCE`, and `OUT_OF_SERVICE`, while preserving a visible restriction flag on `CONDITIONAL_RESTRICTED_USE` instruments (never displayed as plain `AVAILABLE`).
- **Append-only calibration management:** Record `PASS`, `FAIL`, and `CONDITIONAL_RESTRICTED_USE` calibrations with supersession for corrections, enforced in both application code and PostgreSQL role permissions. `FAIL` and `CONDITIONAL_RESTRICTED_USE` automatically open a QA Investigation workflow.
- **Maintenance tracking:** Preventive and corrective maintenance records; open corrective work automatically moves equipment to `UNDER_MAINTENANCE`, and completed records are locked.
- **Protected certificate storage:** Validates uploads by magic bytes and size (PDF, JPEG, PNG), stores files under random UUIDv7 keys outside the web root, and serves downloads strictly through an authorized endpoint with `attachment`, `nosniff`, and `private, no-store` headers. Uploading a certificate never changes equipment status or calibration results (`AC-CAL-06`).
- **Live dashboard & exports:** Every KPI, chart, trend (`6M`/`12M`/`24M`), upcoming schedule, recent activity list, and department summary is computed directly from PostgreSQL (empty registers show zero values and empty states). Includes RFC 4180 CSV exports with formula-injection neutralization and automated due-date reminder notifications.
- **Security architecture:** Invite-only accounts (no public registration routes or APIs), a 6-role RBAC matrix enforced server-side on every endpoint, Argon2id password hashing, first-party database-backed sessions (`HttpOnly`, `Secure` in production, `SameSite=Strict`, SHA-256 hashed tokens, 30 min idle / 12 h absolute timeouts, rotation, logout-all), mandatory TOTP MFA with recovery codes for `ADMIN` and `SUPER_ADMIN`, step-up re-authentication for sensitive actions, a database-enforced last-`SUPER_ADMIN` guard, and trigger-protected immutable audit logs.

## Tech stack

- **Framework:** Next.js (App Router) with TypeScript in strict mode
- **Styling:** Tailwind CSS 4 with ToolCare brand tokens (`#172033` Navy, `#4169F5` Royal Blue, `#00BFEA` Cyan, `#FFFFFF`, `#F5F7FA`, `#E8ECF2`) and Inter typography
- **Database & ORM:** PostgreSQL 16/17 with Prisma 7 and migrations
- **Validation & Security:** Zod (client and server), Argon2id password hashing, Auth.js credentials verification with first-party DB-backed sessions
- **Logging:** `pino` structured logging with secret/token redaction
- **Testing:** Vitest (unit & integration), Playwright + axe-core (E2E at 375, 768, and 1280 px + WCAG 2.1 AA checks)

## Repository layout

| Path                        | Purpose                                                           |
| --------------------------- | ----------------------------------------------------------------- |
| `apps/web`                  | Next.js (App Router) application: UI, API routes, server modules  |
| `apps/web/src/assets/brand` | Cropped brand logo and mark used inside the app and README        |
| `packages/db`               | Prisma schema, migrations, database client, dev seed              |
| `packages/domain`           | Pure business logic (dates, RBAC, password, lockout, status, CSV) |
| `assets/docs`               | Specification (PRD, TRD, database, API, security, test plan, …)   |
| `assets/logo`               | Original high-resolution brand artwork                            |
| `infra/db`                  | SQL for local database roles                                      |
| `scripts`                   | Local DB, SMTP capture, and backup/restore drill helpers          |

## Requirements

- Node.js 22 or newer, pnpm 11
- PostgreSQL 16 (CI/Docker) or a local PostgreSQL 16/17 install

## Local setup (Windows, no Docker)

A private PostgreSQL cluster is created inside the repository (`.local/`, git-ignored) on `127.0.0.1:54329`. It does not touch any other PostgreSQL on the machine.

```powershell
pnpm install
pnpm db:local init                          # one time: cluster, roles, databases, generated .env
pnpm db:local start
pnpm db:generate                            # generate the Prisma client
pnpm db:migrate:deploy                      # apply migrations to the local development database
node packages/db/scripts/run-seed.mjs       # seed fictional demo accounts and master data (no equipment)
pnpm brand:prepare                          # only if apps/web/src/assets/brand is missing
pnpm dev                                    # http://localhost:3000
```

`pnpm db:local stop` stops the cluster. `pnpm db:local with <command>` starts it, runs the command, and stops it again. Set `PG_BIN` if PostgreSQL is not in `C:\Program Files\PostgreSQL\17\bin`.

### Local mail capture (no Docker)

To capture rendered notification/reset/activation emails locally without external SMTP:

```powershell
node scripts/smtp-capture.mjs   # SMTP on 127.0.0.1:1025, JSON inbox at http://127.0.0.1:8025/api/v1/messages
```

### Demo seed accounts (development only)

All demo accounts use fictional `@example.com` addresses and read their initial password from `DEV_SEED_PASSWORD` (defaults to the development placeholder in `packages/db/src/seed.ts`). Never use demo accounts in production.

| Email                    | Role          |
| ------------------------ | ------------- |
| `superadmin@example.com` | `SUPER_ADMIN` |
| `admin@example.com`      | `ADMIN`       |
| `qamanager@example.com`  | `QA_MANAGER`  |
| `qaengineer@example.com` | `QA_ENGINEER` |
| `technician@example.com` | `TECHNICIAN`  |
| `viewer@example.com`     | `VIEWER`      |

### Backup and restore drill (local)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/backup-restore.ps1
```

Creates a custom-format `pg_dump` and SHA-256 manifest in `.local/backups/<timestamp>/`, restores into a temporary `toolcare_restore_verify` database, verifies row counts and `audit_logs_id_seq`, and drops the temporary database.

### With Docker instead

`docker-compose.yml` starts PostgreSQL 16 and Mailpit. Create the roles once with `infra/db/init-roles.sql` (see the comment at the end of the compose file) and copy `.env.example` to `.env`. This path has not been exercised on the build machine.

## Commands

| Command                         | What it does                                                    |
| ------------------------------- | --------------------------------------------------------------- |
| `pnpm format:check`             | Prettier formatting check                                       |
| `pnpm lint`                     | ESLint (includes the ban on unsafe raw SQL)                     |
| `pnpm typecheck`                | TypeScript strict checks for every package                      |
| `pnpm test`                     | Unit tests (Vitest)                                             |
| `pnpm test:integration`         | Database & API integration tests (needs local Postgres)         |
| `pnpm build`                    | Production build                                                |
| `pnpm test:e2e`                 | Playwright + axe-core tests (build first; needs local Postgres) |
| `pnpm audit --audit-level=high` | Dependency vulnerability audit                                  |

## Security notes

- No secrets in the repository. `.env.example` holds placeholders; values starting with `replace-with` are rejected at startup.
- Migrations only ever run against the local development database. Nothing in this repository deploys anything.

## Documentation

The full specification and engineering record lives in [`assets/docs`](assets/docs):

| Document                                                                                                                                          | What it covers                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| [PRD.md](assets/docs/PRD.md) / [BRD.md](assets/docs/BRD.md) / [MRD.md](assets/docs/MRD.md)                                                        | Product, business, and market requirements  |
| [TRD.md](assets/docs/TRD.md) / [ARCHITECTURE.md](assets/docs/ARCHITECTURE.md)                                                                     | Technical design and system architecture    |
| [DATABASE_DESIGN.md](assets/docs/DATABASE_DESIGN.md) / [API_SPECIFICATION.md](assets/docs/API_SPECIFICATION.md)                                   | Schema, roles, and REST API contract        |
| [AUTHENTICATION_AUTHORIZATION.md](assets/docs/AUTHENTICATION_AUTHORIZATION.md) / [SECURITY_REQUIREMENTS.md](assets/docs/SECURITY_REQUIREMENTS.md) | RBAC, sessions, MFA, and security controls  |
| [DESIGN_SPECIFICATION.md](assets/docs/DESIGN_SPECIFICATION.md) / [UI_UX_GUIDELINES.md](assets/docs/UI_UX_GUIDELINES.md)                           | Brand tokens, layout, and UI guidelines     |
| [TEST_PLAN.md](assets/docs/TEST_PLAN.md) / [RELEASE_CHECKLIST.md](assets/docs/RELEASE_CHECKLIST.md)                                               | Verification strategy and release readiness |
| [DEPLOYMENT_GUIDE.md](assets/docs/DEPLOYMENT_GUIDE.md) / [BACKUP_RECOVERY_PLAN.md](assets/docs/BACKUP_RECOVERY_PLAN.md)                           | Deployment and backup/restore procedures    |

## Author

Built by [Prasad](https://github.com/Prasadboy-ux). The brand logo and mark are in [`assets/logo`](assets/logo), with web-sized versions in [`apps/web/src/assets/brand`](apps/web/src/assets/brand).

## License

MIT — see [LICENSE](LICENSE).
