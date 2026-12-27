# Test Results Report — ToolCare Platform (Part 1 Security & Frontend)

> **Execution Guarantee:** Every metric below comes from direct test and build executions executed in this environment _after_ the final source edit. Checks blocked by sandbox network or quota constraints are marked explicitly.

---

## 1. Execution Summary After Final Edits

| Suite / Check                        | Exact Command                                                  | Result                             | Observed Counts & Timing                                                                                                 |
| ------------------------------------ | -------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Prettier Format Check**            | `pnpm run format:check`                                        | **PASSED** (`exit 0`)              | All workspace files formatted                                                                                            |
| **ESLint**                           | `pnpm run lint`                                                | **PASSED** (`exit 0`)              | `0` errors, `0` warnings                                                                                                 |
| **TypeScript Typecheck**             | `pnpm run typecheck`                                           | **PASSED** (`exit 0`)              | `@toolcare/domain`, `@toolcare/db`, `@toolcare/web` (`next typegen && tsc --noEmit`)                                     |
| **Next.js Production Build**         | `pnpm --filter @toolcare/web exec next build --webpack`        | **PASSED** (`exit 0`)              | Webpack compile `42s`, TypeScript `25.9s`, `97/97` static/dynamic pages in `4.9s`                                        |
| **Default Turbopack Build**          | `pnpm run build`                                               | **BLOCKED in sandbox**             | `TurbopackInternalError: failed to create junction point ... Access is denied (os error 5)`                              |
| **Domain Unit Suite**                | `pnpm run test:unit` (`@toolcare/domain`)                      | **PASSED** (`exit 0`)              | `10` test files, `513` tests passed (`1.18s`)                                                                            |
| **Web Unit Suite**                   | `pnpm run test:unit` (`@toolcare/web`)                         | **PASSED** (`exit 0`)              | `12` test files, `90` tests passed (`2.24s`)                                                                             |
| **DB Guard Integration Suite**       | `pnpm --filter @toolcare/db test:integration`                  | **PASSED** (`exit 0`)              | `6` test files, `28` tests passed (`13.58s`)                                                                             |
| **Web API & Security Integration**   | `pnpm --filter @toolcare/web test:integration`                 | **PASSED** (`exit 0`)              | `11` test files, `39` tests passed (`69.92s`)                                                                            |
| **Playwright E2E + Axe WCAG 2.1 AA** | `pnpm --filter @toolcare/web exec playwright test --workers=1` | **PASSED** (`exit 0`)              | `131` passed, `4` intentional desktop-only workflow skips on `375px`/`768px`, `0` failed (`3.4m`)                        |
| **DOM Spacing & Icon Telemetry**     | `node .../capture-spacing.mjs`                                 | **PASSED** (`exit 0`)              | `login`, `dashboard`, `compliance`, `uncertainty`: `0` unmeasured nodes, `0` unnamed icons, `0` blocked controls         |
| **Backup & Restore Drill**           | `powershell -File scripts\backup-restore.ps1`                  | **PASSED** (`exit 0`)              | Drill `20261227T151147Z`: `18/18` table row counts match, `audit_logs_id_seq=417`, `60/60` SHA-256 manifest hashes valid |
| **Better Design MCP Scoring**        | `check-comprehension` / `inspect-spacing(states)`              | **NOT VERIFIED / QUOTA EXHAUSTED** | Monthly 300-call free Better Design MCP limit exhausted on `check-comprehension`                                         |
| **Dependency Advisory Scan**         | `pnpm audit --audit-level=low`                                 | **NOT VERIFIED / BLOCKED**         | Sandbox network policy blocks `registry.npmjs.org` (`403`)                                                               |

---

## 2. Highlighted Security & Performance Evidence

- **V2 Security & ISO Suite ([v2-security-iso.integration.test.ts](file:///d:/learning/tool-care/apps/web/src/server/v2-security-iso.integration.test.ts)):** `11/11` passed (`5,364ms`), validating `SEC-01` (public login CSRF & XFF proxy gate), `SEC-02` (IP credential-stuffing block without target account DoS), `SEC-03` (MFA pending secret isolation & brute-force session revocation), `SEC-04` (password change session rotation & sibling revocation), `SEC-05` (MFA re-enroll block, cross-equipment cert rejection, activity audit logging), `ADM-01` (RBAC, anti-escalation, step-up reauth, MFA policy propagation), and `ISO-01..05`.
- **RBAC Matrix ([p9-rbac-complete.integration.test.ts](file:///d:/learning/tool-care/apps/web/src/server/p9-rbac-complete.integration.test.ts)):** Verified allow/deny responses for all 6 roles across all legacy & protected endpoints (`1,801ms`) plus local SMTP capture email delivery (`341ms`).
- **5,000-Record Load Benchmark ([p10-perf.integration.test.ts](file:///d:/learning/tool-care/apps/web/src/server/p10-perf.integration.test.ts)):** Measured P95 latency `33.47ms` for paginated `/api/v1/equipment` and `157.6ms` for `/api/v1/dashboard/summary` (target `< 300ms`).
- **Multi-Viewport Browser Verification (`375px`, `768px`, `1280px`):** `security.spec.ts`, `shell.spec.ts`, `workflows.spec.ts`, and `v2-enterprise.spec.ts` passed with zero critical/serious `@axe-core/playwright` violations, zero horizontal scrollbars on mobile/tablet, zero React hydration errors, and verified TOTP enrollment + recovery codes flow.
