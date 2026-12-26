# ToolCare

Know your equipment. Control your calibration.

ToolCare is a web application for manufacturing companies to manage measuring instruments, calibration records, certificates, maintenance and equipment status. It is a record-keeping tool: it does not make a company compliant with, or accredited to, any standard.

**Status:** development, phase P1 (project foundation) complete. See [CHANGELOG.md](CHANGELOG.md) and [IMPLEMENTATION_NOTES.md](IMPLEMENTATION_NOTES.md).

## Repository layout

| Path              | Purpose                                                          |
| ----------------- | ---------------------------------------------------------------- |
| `apps/web`        | Next.js (App Router) application: UI, API routes, server modules |
| `packages/db`     | Prisma schema, migrations, database client                       |
| `packages/domain` | Pure business logic (dates now; status derivation in P4)         |
| `assets/docs`     | Specification (PRD, TRD, database, API, security, test plan, …)  |
| `assets/logo`     | Original brand artwork                                           |
| `infra/db`        | SQL for local database roles                                     |
| `scripts`         | Local development helpers                                        |

## Requirements

- Node.js 22 or newer, pnpm 11
- PostgreSQL 16 (CI) or a local PostgreSQL 16/17 install, or Docker (see below)

## Local setup (Windows, no Docker)

A private PostgreSQL cluster is created inside the repository (`.local/`, git-ignored) on `127.0.0.1:54329`. It does not touch any other PostgreSQL on the machine.

```powershell
pnpm install
pnpm db:local init        # one time: cluster, roles, databases, generated .env
pnpm db:local start
pnpm db:generate          # generate the Prisma client
pnpm db:migrate:deploy    # apply migrations to the local development database
pnpm brand:prepare        # only if src/assets/brand is missing
pnpm dev                  # http://localhost:3000
```

`pnpm db:local stop` stops the cluster. `pnpm db:local with <command>` starts it, runs the command and stops it again, for example `pnpm db:local with pnpm test:integration`.

Set `PG_BIN` if PostgreSQL is not in `C:\Program Files\PostgreSQL\17\bin`.

### With Docker instead

`docker-compose.yml` starts PostgreSQL 16 and Mailpit. Create the roles once with `infra/db/init-roles.sql` (see the comment at the end of the compose file) and copy `.env.example` to `.env`. This path has not been exercised on the build machine.

## Commands

| Command                 | What it does                                                  |
| ----------------------- | ------------------------------------------------------------- |
| `pnpm lint`             | ESLint (includes the ban on unsafe raw SQL)                   |
| `pnpm typecheck`        | TypeScript strict checks for every package                    |
| `pnpm test`             | Unit tests (Vitest)                                           |
| `pnpm test:integration` | Database tests; needs the local database running              |
| `pnpm build`            | Production build                                              |
| `pnpm test:e2e`         | Playwright tests (build first; needs the database for health) |
| `pnpm format:check`     | Prettier                                                      |

## Security notes

- No secrets in the repository. `.env.example` holds placeholders; values starting with `replace-with` are rejected at startup.
- Migrations only ever run against the local development database. Nothing in this repository deploys anything.
