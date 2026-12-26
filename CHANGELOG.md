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
