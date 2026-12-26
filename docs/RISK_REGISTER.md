# ToolCare — Risk Register

Scoring: Likelihood (L) and Impact (I) on 1 to 5. Score = L × I.

| ID | Category | Risk | L | I | Score | Mitigation | Owner |
|----|----------|------|---|---|-------|-----------|-------|
| R-01 | Business | Users keep using spreadsheets in parallel, so ToolCare data is incomplete | 4 | 4 | 16 | Data migration plan, UAT with real data, leadership mandate | Owner |
| R-02 | Business | Scope creep into machine management delays V1 | 4 | 3 | 12 | Strict V1 scope in PRD, roadmap gates | Owner |
| R-03 | Business | Acceptance criteria defined inconsistently across instruments | 3 | 4 | 12 | Required acceptance criteria field, QA_MANAGER review | QA_MANAGER |
| R-04 | Business | Misunderstanding that software ensures compliance | 3 | 5 | 15 | Explicit disclaimers in documentation and UI, training | Owner |
| R-05 | Technical | Status derivation bug shows out-of-service equipment as available | 2 | 5 | 10 | Pure function with exhaustive tests, derived status integrity test | Tech Lead |
| R-06 | Technical | Time zone errors shift due dates by one day | 3 | 3 | 9 | UTC storage, date-only fields for due dates, tests across boundaries | Tech Lead |
| R-07 | Technical | Scheduler sends duplicate or missed reminders | 3 | 3 | 9 | Dedupe key, advisory lock, retry, admin visibility | Tech Lead |
| R-08 | Technical | Performance degrades beyond expected record count | 2 | 3 | 6 | Indexes, load test at 5,000 records | Tech Lead |
| R-09 | Security | Credential attacks against admin accounts | 3 | 5 | 15 | MFA for admins, throttling, monitoring | Tech Lead |
| R-10 | Security | Malicious file uploaded as certificate | 2 | 4 | 8 | Validation, private storage, attachment downloads | Tech Lead |
| R-11 | Security | Last SUPER_ADMIN locked out | 2 | 4 | 8 | Recovery procedure, guard, documented break-glass account process | IT Admin |
| R-12 | Security | Secrets committed to repository | 2 | 5 | 10 | Secret scanning in CI, environment-only config | Tech Lead |
| R-13 | Operational | Backup not restorable when needed | 2 | 5 | 10 | Weekly automated restore test, quarterly drill | IT Admin |
| R-14 | Operational | Single server failure causes downtime | 3 | 3 | 9 | Documented recovery, acceptable for V1 by owner decision | IT Admin |
| R-15 | Operational | SMTP outage stops reminders | 3 | 2 | 6 | Queue and retry, dashboard warning | IT Admin |
| R-16 | Project | Team capacity and skills insufficient for chosen stack | 3 | 4 | 12 | Stack kept familiar, training plan, staged delivery | Owner |
| R-17 | Project | Documentation drift from implementation | 3 | 3 | 9 | Docs updated as part of DoD, consistency review per phase | Tech Lead |
| R-18 | Regulatory | Company expects features that support specific standard clauses not covered in V1 | 3 | 3 | 9 | Gap analysis with quality team before each release | QA_MANAGER |
