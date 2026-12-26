# Repository Audit (`main` baseline)

This inventory was produced before reorganizing files on branch `chore/repo-polish`.

## 1. Top-Level Structure Inventory

| Entry              | Kind                                 | Role / Status                                                                                                                                                                                                                                                                                                                  |
| ------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web/`        | Workspace app                        | Next.js 16 App Router UI, API route handlers, server services, and Playwright E2E tests                                                                                                                                                                                                                                        |
| `packages/domain/` | Workspace package                    | Pure business logic (`status`, `rbac`, `dates`, `csv`, `password`, `lockout`, `uuid`) and Vitest unit tests                                                                                                                                                                                                                    |
| `packages/db/`     | Workspace package                    | Prisma 7 schema, PostgreSQL migrations, seed scripts, and DB integration tests                                                                                                                                                                                                                                                 |
| `assets/docs/`     | Specification folder (**misplaced**) | 29 specification markdown files (`PRD.md`, `TRD.md`, `ARCHITECTURE.md`, etc.); brief/plan expect `docs/`                                                                                                                                                                                                                       |
| `assets/logo/`     | Brand source artwork                 | High-resolution source PNGs (`ToolCare Precision Equipment Logo.png`, `Blue Gear Caliper Quality Badge.png`)                                                                                                                                                                                                                   |
| `docs/`            | Documentation folder                 | Currently contains only `docs/CODE_REVIEW.md` (untracked review deliverable)                                                                                                                                                                                                                                                   |
| `infra/db/`        | Database role setup                  | SQL role/database bootstrap (`init-roles.sql`), referenced by CI, Compose, and `scripts/local-db.ps1`                                                                                                                                                                                                                          |
| `scripts/`         | Local developer scripts              | `local-db.ps1`, `smtp-capture.mjs`, `backup-restore.ps1`                                                                                                                                                                                                                                                                       |
| `.github/`         | CI configuration                     | `workflows/ci.yml`                                                                                                                                                                                                                                                                                                             |
| Root files         | Project config & docs                | `README.md`, `CHANGELOG.md`, `IMPLEMENTATION_NOTES.md`, `LICENSE` (MIT placeholder conflict), `.env.example`, `.gitignore`, `.prettierignore`, `.editorconfig`, `.gitattributes`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc.json`, `docker-compose.yml` |

## 2. Generated, Scratch, Misplaced, and Stale Items

1. **Misplaced specifications (`assets/docs/`)**:
   - All 29 product/architecture/security specifications reside in `assets/docs/` instead of root `docs/`.
   - Stale links pointing to `assets/docs/` exist in `README.md`, `IMPLEMENTATION_NOTES.md`, and `docs/CODE_REVIEW.md`.
2. **Untracked editor/agent directory (`.kilo/`)**:
   - Contains `.kilo/agent-manager.json` and `.kilo/worktrees/`.
   - Missing from root `.gitignore` and `.prettierignore`, causing `pnpm format:check` (`prettier --check .`) to fail.
3. **Leftover local scratch scripts inside `.local/`**:
   - Active database & storage directories: `.local/pgdata/`, `.local/pg-superuser.pwd`, `.local/postgres.log`, `.local/postgres.out`, `.local/storage/`, `.local/backups/` (keep for local dev runtime).
   - Unused one-off debug files: `.local/capture.mjs`, `.local/compare.mjs`, `.local/diagnose.mjs`, `.local/hydrate-diff.mjs`, `.local/start-web.ps1`, `.local/screenshots/` (provably unused scratch artifacts).
4. **Generated build & test directories (git-ignored, present locally)**:
   - `apps/web/.next/`, `apps/web/next-env.d.ts`, `apps/web/test-results/`
   - `packages/db/src/generated/`, `packages/db/.seed-out/`
   - `packages/domain/coverage/`
   - `.gitignore` already covers these paths; `.prettierignore` covers most, but omits `.kilo`, `packages/db/.seed-out`, `apps/web/next-env.d.ts`, and `out`.
5. **Brand asset relationship (not duplicate clutter)**:
   - `assets/logo/` holds full-resolution original PNG artwork (used as input by `apps/web/scripts/prepare-brand.mjs`).
   - `apps/web/src/assets/brand/` (`toolcare-logo.png`, `toolcare-mark.png`) holds cropped, web-sized assets imported by Next.js pages and components. Neither set is duplicated or unused.
6. **Module & component usage audit**:
   - Every file in `apps/web/src/components/`, `apps/web/src/lib/`, `apps/web/src/server/`, `apps/web/src/i18n/`, `packages/domain/src/`, and `packages/db/src/` is referenced by application routes, services, or test suites (0 unreferenced source files).
   - File naming is uniform `kebab-case` per source folder (and `UPPER_SNAKE_CASE.md` for specification docs).
7. **Package script & license gaps**:
   - Root `package.json` defines `test` but lacks explicit `test:unit` and `db:seed` scripts.
   - Root `LICENSE` contains an MIT license (`Copyright (c) 2026 Ricky Clay-01`) and `package.json` declares `"license": "MIT"`, whereas the repository requires an undecided-license placeholder (`UNLICENSED`).

## 3. Planned Cleanup Actions

1. Commit this audit (`docs/REPO_AUDIT.md`) first before modifying files.
2. Move all 29 specification files from `assets/docs/` to `docs/` via `git mv`, remove empty `assets/docs/`, and update every link in `IMPLEMENTATION_NOTES.md`, `README.md`, and `docs/CODE_REVIEW.md`.
3. Remove unused scratch files under `.local/` (keeping PostgreSQL cluster data, storage, and backups) plus stale generated `coverage/` and `test-results/` directories; ensure `.gitignore` and `.prettierignore` cover `.kilo/` and all generated paths; add `test:unit` and `db:seed` scripts to root `package.json`.
4. Replace `LICENSE` with the `"All rights reserved. License to be decided by the owner."` placeholder and update `package.json` `"license"` to `"UNLICENSED"`.
5. Capture real 1280 px screenshots from the local app (clean empty-register seeded state) to `docs/screenshots/` and rewrite `README.md` with verified commands and resolved relative links.
