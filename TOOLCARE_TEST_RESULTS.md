# ToolCare V2 — Automated Test & Validation Results

> **Verification Policy:** All results below reflect real executions performed _after_ final code changes in `d:\learning\tool-care`. Skipped or sandbox-blocked checks are stated explicitly.

---

## 1. Master Test Matrix (Post-Final-Edit)

| Test Tier                            | Package / Scope                                       | Command                                                 | Passed / Failed / Skipped                                                                                     | Duration | Exit Code |
| ------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------- | --------- |
| **Prettier Format**                  | Entire workspace                                      | `pnpm run format:check`                                 | All matched files clean                                                                                       | —        | `0`       |
| **ESLint Static Analysis**           | Entire workspace                                      | `pnpm run lint`                                         | 0 errors, 0 warnings                                                                                          | —        | `0`       |
| **TypeScript & Route Types**         | `@toolcare/domain`, `@toolcare/db`, `@toolcare/web`   | `pnpm run typecheck`                                    | All 3 packages + `next typegen` passed                                                                        | —        | `0`       |
| **Production Build (Webpack)**       | `@toolcare/web`                                       | `pnpm --filter @toolcare/web exec next build --webpack` | Compiled (`42s`), TS (`25.9s`), `97/97` routes (`4.9s`)                                                       | `~73s`   | `0`       |
| **Default Build (Turbopack)**        | `@toolcare/web`                                       | `pnpm run build`                                        | **BLOCKED in sandbox** (`os error 5` junction denial)                                                         | —        | `1`       |
| **Domain Unit Suite**                | `@toolcare/domain` (`10` files)                       | `pnpm run test:unit`                                    | **513 passed**, 0 failed, 0 skipped                                                                           | `1.18s`  | `0`       |
| **Web Unit Suite**                   | `@toolcare/web` (`12` files)                          | `pnpm run test:unit`                                    | **90 passed**, 0 failed, 0 skipped                                                                            | `2.24s`  | `0`       |
| **DB Guard Integration Suite**       | `@toolcare/db` (`6` files)                            | `pnpm --filter @toolcare/db test:integration`           | **28 passed**, 0 failed, 0 skipped                                                                            | `13.58s` | `0`       |
| **Web API & ISO Integration Suite**  | `@toolcare/web` (`11` files)                          | `pnpm --filter @toolcare/web test:integration`          | **39 passed**, 0 failed, 0 skipped                                                                            | `69.92s` | `0`       |
| **Playwright E2E + Axe WCAG 2.1 AA** | `4` specs × `3` viewports (`375`, `768`, `1280`)      | `playwright test --workers=1`                           | **131 passed**, 0 failed, **4 skipped** (intentional desktop-only mutating workflow specs on `375px`/`768px`) | `3.4m`   | `0`       |
| **DOM Geometry Telemetry**           | `/login`, `/dashboard`, `/compliance`, `/uncertainty` | `node .../capture-spacing.mjs`                          | `0` unmeasured, `0` unnamed icons, `0` pointer-blocked controls                                               | `<10s`   | `0`       |
| **Backup & Restore Drill**           | `toolcare_dev` -> `toolcare_restore_verify`           | `powershell -File scripts\backup-restore.ps1`           | **18/18** table counts matched, `audit_logs_id_seq=417`, **60/60** SHA-256 hashes valid (`20261227T151147Z`)  | `<10s`   | `0`       |
| **Better Design MCP Checks**         | `check-comprehension` / hosted `inspect-spacing`      | Better Design MCP                                       | **NOT VERIFIED / QUOTA EXHAUSTED** (300 monthly calls reached)                                                | —        | —         |
| **Dependency Advisory Audit**        | npm registry advisories                               | `pnpm audit --audit-level=low`                          | **NOT VERIFIED / BLOCKED** (offline sandbox `403`)                                                            | —        | `1`       |

---

## 2. Detailed Suite Breakdown

### A. `@toolcare/domain` Unit Tests (`10` files, `513` tests passed)

- `rbac.test.ts` (`461` tests): Complete `PERMISSION_MATRIX`, role hierarchy, mandatory MFA role detection, anti-escalation helpers.
- `dates.test.ts` (`20` tests): Timezone-aware local dates & ISO formatting (`Asia/Jakarta`, UTC boundaries).
- `status.test.ts` (`8` tests): Calibration interval due-date math and equipment status derivation precedence.
- `uncertainty.test.ts` (`4` tests): Student-$t$ quantiles, JCGM 100 / ILAC P14 budget evaluation, SI unit conversion (`um` -> `mm`), dimension error rejection, GUM rounding.
- `traceability.test.ts` (`2` tests): Chain traversal cycle guard, missing/withdrawn certificate detection, expired reference/provider detection, out-of-scope rejection, ILAC G24 recommendations.
- `uuid.test.ts` (`4`), `password.test.ts` (`4`), `lockout.test.ts` (`4`), `types.test.ts` (`3`), `csv.test.ts` (`3`).

### B. `@toolcare/db` Integration Tests (`6` files, `28` tests passed)

- `audit-immutability.integration.test.ts` (`11`), `p2-db-guards.integration.test.ts` (`5`), `v2-qms-guards.integration.test.ts` (`5` — verifies `DELETE` denied on `measurement_observations`, `impartiality_records`, `environmental_logs`, `intermediate_checks`, `approval_records`, `document_revisions`, `uncertainty_budgets`, plus SQL trigger locks on approved uncertainty budgets/components and approved document revisions), `p5-calibration-guards.integration.test.ts` (`3`), `p4-equipment-guards.integration.test.ts` (`3`), `p6-maintenance-guards.integration.test.ts` (`1`).

### C. `@toolcare/web` Integration Tests (`11` files, `39` tests passed)

- `v2-security-iso.integration.test.ts` (`11` tests, `5,364ms`): Verifies `SEC-01..05`, `ADM-01`, `ISO-01..05`.
- `p2-auth-adm` (`9`), `p9-notifications-audit` (`4`), `p3-master-data-rbac` (`3`), `p9-rbac-complete` (`2`), `p8-dashboard` (`2`), `p7-certificates` (`2`), `p5-calibration` (`2`), `p4-equipment` (`2`), `p6-maintenance` (`1`), `p10-perf` (`1` — 5,000 equipment P95: `/equipment=33.47ms`, `/dashboard/summary=157.6ms`).

### D. Playwright E2E + Axe WCAG 2.1 AA (`131` passed, `4` skipped, `0` failed)

- `security.spec.ts`: 22 public registration candidates return `404` (`GET`/`POST`), strict nonce CSP + security headers, fresh server `X-Request-Id`, minimal `/api/v1/health`.
- `shell.spec.ts`: Unauthenticated redirects, password toggle, landmarks, keyboard focus & skip link, viewport navigation layouts (`375px`, `768px`, `1280px`), reduced motion, `403`/`404`/`500` handling.
- `workflows.spec.ts`: Core WCAG 2.1 AA scans, E2E equipment -> calibration FAIL -> investigation QA release -> equipment delete, certificate upload/download/withdraw (`.pdf`/`.jpg`/`.png`), keyboard login/logout.
- `v2-enterprise.spec.ts`: Open-redirect blocking, generic auth error, `/mfa` TOTP enrollment + recovery codes, all 7 Admin routes (`/admin`, `/admin/users`, `/admin/roles`, `/admin/security`, `/admin/sessions`, `/admin/audit-logs`, `/admin/settings`), all 13 V2 ISO modules (`/calibrations/workflow`, `/calibrations/due`, `/traceability`, `/uncertainty`, `/suppliers`, `/competency`, `/environment`, `/nonconformities`, `/documents/controlled`, `/compliance`, `/audits`, `/management-review`, `/reports`), interactive GUM uncertainty budget creation, zero serious/critical axe violations, and zero mobile/tablet overflow.
