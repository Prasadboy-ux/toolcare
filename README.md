# ToolCare

Know your equipment. Control your calibration.

ToolCare is a web application for manufacturing companies to manage measuring instruments, calibration records, certificates, maintenance and equipment status. It is a record-keeping tool: it does not make a company compliant with, or accredited to, any standard.

**Status:** Phases P1–P10 implemented and verified locally (pending remote CI, staging environment verification, penetration test, UAT, and owner/QA Manager sign-off). See [CHANGELOG.md](CHANGELOG.md), [IMPLEMENTATION_NOTES.md](IMPLEMENTATION_NOTES.md), and [RELEASE_CHECKLIST.md](assets/docs/RELEASE_CHECKLIST.md).

## Repository layout

| Path              | Purpose                                                           |
| ----------------- | ----------------------------------------------------------------- |
| `apps/web`        | Next.js (App Router) application: UI, API routes, server modules  |
| `packages/db`     | Prisma schema, migrations, database client, dev seed              |
| `packages/domain` | Pure business logic (dates, RBAC, password, lockout, status, CSV) |
| `assets/docs`     | Specification (PRD, TRD, database, API, security, test plan, …)   |
| `assets/logo`     | Original brand artwork                                            |
| `infra/db`        | SQL for local database roles                                      |
| `scripts`         | Local DB, SMTP capture, and backup/restore drill helpers          |

## Requirements

- Node.js 22 or newer, pnpm 11
- PostgreSQL 16 (CI/Docker) or a local PostgreSQL 16/17 install

## Local setup (Windows, no Docker)

A private PostgreSQL cluster is created inside the repository (`.local/`, git-ignored) on `127.0.0.1:54329`. It does not touch any other PostgreSQL on the machine.

```powershell
pnpm install
pnpm db:local init        # one time: cluster, roles, databases, generated .env
pnpm db:local start
pnpm db:generate          # generate the Prisma client
pnpm db:migrate:deploy    # apply migrations to the local development database
pnpm db:seed              # seed fictional demo accounts and master data (no equipment)
pnpm brand:prepare        # only if src/assets/brand is missing
pnpm dev                  # http://localhost:3000
```

`pnpm db:local stop` stops the cluster. `pnpm db:local with <command>` starts it, runs the command and stops it again. Set `PG_BIN` if PostgreSQL is not in `C:\Program Files\PostgreSQL\17\bin`.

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
