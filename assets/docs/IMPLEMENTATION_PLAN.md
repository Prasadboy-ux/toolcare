# ToolCare — Implementation Plan

## 1. Repository Structure
```
toolcare/
  apps/web/            Next.js application
  packages/db/         Prisma schema, migrations, seed
  packages/domain/     Status rules, validation schemas, pure logic
  docs/                This documentation package
  .env.example
```
(Single application package is acceptable for V1; split only if reuse emerges.)

## 2. Coding Standards
- TypeScript strict mode; no `any` without a documented exception.
- ESLint and Prettier enforced in CI.
- Conventional commits.
- Pull requests require one reviewer and passing CI.

## 3. Task Breakdown (per phase)
### P1 Foundation
- T1.1 Initialize Next.js, TypeScript, Tailwind, lint, format
- T1.2 Configure Prisma with PostgreSQL, first migration
- T1.3 Environment validation with Zod at startup
- T1.4 CI pipeline: install, lint, typecheck, unit tests, build
- T1.5 Structured logger with redaction rules

### P2 Authentication
- T2.1 User and session tables, Argon2id hashing utility
- T2.2 Login endpoint, throttling, generic errors
- T2.3 Session cookie, rotation, idle and absolute timeouts
- T2.4 Logout and logout-all
- T2.5 Password reset request and confirm, hashed single-use tokens
- T2.6 Activation flow
- T2.7 TOTP enrollment and verification, recovery codes
- T2.8 Admin user endpoints and UI
- T2.9 Re-authentication step-up
- T2.10 Last-SUPER_ADMIN guard and tests

### P3 to P9
Detailed in each module's acceptance criteria inside TEST_PLAN.md (AC-xx identifiers).

## 4. Definition of Done (task level)
- Code merged with review.
- Unit tests for domain logic; integration tests for endpoints with authorization cases.
- Audit events emitted and verified by test.
- Documentation updated if behavior changed.
- No secrets in diff.

## 5. Branching
Trunk-based with short-lived feature branches. Protected main branch.

## 6. Seed Data Rules
Fictional equipment codes (e.g., DEMO-MT-001), fictional users with `.example` email domains.
