# ToolCare — Technical Requirements Document (TRD)

## 1. Technology Stack
| Layer | Choice | Justification |
|-------|--------|---------------|
| Framework | Next.js (App Router), TypeScript (strict) | Single codebase for UI and server logic; strong typing |
| Styling | Tailwind CSS | Consistent design tokens (UI_UX_GUIDELINES.md) |
| Database | PostgreSQL 16 | Relational integrity, constraints, mature tooling |
| ORM | Prisma | Typed queries, migrations |
| Auth | Auth.js (credentials provider) with database-backed sessions | Server-side session revocation; no JWT-only logout gap |
| Validation | Zod | Shared schemas on client and server |
| Unit/integration tests | Vitest | Fast, TypeScript-native |
| E2E tests | Playwright | Browser-level workflow and responsive tests |
| Email | SMTP provider (configurable) | Reminders and reset emails |
| File storage | Private filesystem volume behind a storage adapter (S3-compatible optional) | See FILE_STORAGE_DESIGN.md |
| Password hashing | Argon2id | OWASP recommended |
| Logging | Structured JSON logs, pino | Operational visibility |

## 2. Non-Functional Requirements Mapping
See PRD section 7. Each NFR maps to a design decision in ARCHITECTURE.md and a test in TEST_PLAN.md.

## 3. Environments
- Development (local, seeded test data, no real company data).
- Staging (production-like, anonymized data only).
- Production (company infrastructure).

## 4. Browser Support
Current two versions of Chrome, Edge, Safari (iOS and macOS), Firefox. Internet Explorer is not supported.

## 5. Interfaces
- Browser UI (responsive).
- REST API under /api/v1 (API_SPECIFICATION.md).
- Outbound SMTP.
- Optional outbound S3-compatible storage.

## 6. Data Requirements
- Currency: none stored in V1.
- Time: all timestamps stored in UTC; displayed in the user's configured time zone (default Asia/Jakarta, assumption A-04).
- Dates: calibration due dates computed in the company's local date.
- Character encoding: UTF-8.

## 7. Configuration
All secrets via environment variables. No secrets in source control. See .env.example in the repository (to be created at implementation).

## 8. Performance Targets
- P95 API response under 300 ms for list endpoints with 5,000 equipment rows and indexes in place.
- Dashboard aggregates computed on request with indexed queries; caching deferred until measured necessity.

## 9. Logging, Monitoring and Error Handling
- No sensitive values logged (passwords, tokens, session IDs).
- Errors return a stable error envelope (API_SPECIFICATION.md).
- Health endpoint for uptime checks.

## 10. Constraints
- Single-company deployment in V1.
- Operates without internet access except for SMTP and optional storage endpoints.

## 11. Open Technical Decisions
See DOCUMENTATION_REVIEW.md, decision list D-01 to D-08.
