# ToolCare — Development Roadmap

Phases are sequential where dependencies exist. Each phase ends with a gate (see RELEASE_CHECKLIST.md for release gates).

| Phase | Name | Depends on | Exit criteria |
|-------|------|-----------|---------------|
| P0 | Documentation approval | None | Owner signs off PRD, TRD, DATABASE_DESIGN, API_SPECIFICATION, AUTHENTICATION_AUTHORIZATION |
| P1 | Project foundation | P0 | Repo, CI, lint, type check, empty app shell, DB migrations running |
| P2 | Authentication and admin | P1 | Login, lockout, reset, sessions, admin user management, audit for auth events |
| P3 | Master data | P2 | Departments, locations, categories, RBAC enforcement tests passing |
| P4 | Equipment register | P3 | CRUD, list, filters, status derivation tests |
| P5 | Calibration management | P4 | Record calibration, history, append-only enforcement, FAIL investigation flow |
| P6 | Maintenance | P4 | Preventive and corrective records, UNDER_MAINTENANCE status |
| P7 | Certificates | P5, P6 | Secure upload and download, authorization tests |
| P8 | Dashboard and exports | P4 to P7 | All metrics verified against seeded database fixtures |
| P9 | Notifications and audit viewer | P2, P5 | Reminder job, dedupe, retries, audit viewer |
| P10 | Hardening, UAT and deployment | All | Security review, performance test, UAT sign-off, backup restore test |

## Milestones
- M1 Foundation complete (end P1)
- M2 Secure access complete (end P2)
- M3 Core quality workflows (end P5)
- M4 Feature-complete V1 candidate (end P9)
- M5 Production release (end P10)

Durations are not estimated in this version because team size and availability are not defined (assumption A-09).
