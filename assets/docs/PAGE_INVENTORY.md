# ToolCare — Page Inventory

| # | Route | Page | Purpose | Roles | Priority |
|---|-------|------|---------|-------|----------|
| 1 | /login | Login | Sign in | Public | V1 |
| 2 | /password-reset | Request reset | Start reset | Public | V1 |
| 3 | /password-reset/[token] | Set new password | Complete reset | Public (token) | V1 |
| 4 | /activate/[token] | Activate account | Set password | Public (token) | V1 |
| 5 | /mfa | MFA challenge | Enter TOTP | Pending session | V1 (admins) |
| 6 | /dashboard | Dashboard | Metrics and schedule | All | V1 |
| 7 | /equipment | Equipment list | Browse register | All | V1 |
| 8 | /equipment/new | Create equipment | Register instrument | QA_ENGINEER+ | V1 |
| 9 | /equipment/[id] | Equipment detail | Overview | All | V1 |
| 10 | /equipment/[id]/edit | Edit equipment | Update master data | QA_ENGINEER+ | V1 |
| 11 | /equipment/[id]/calibrations/new | Record calibration | Calibration event | QA_ENGINEER+ | V1 |
| 12 | /calibrations/[id] | Calibration detail | View record | All | V1 |
| 13 | /calibrations/due | Calibration schedule | Upcoming and overdue | All | V1 |
| 14 | /equipment/[id]/maintenance/new | New maintenance | Log work | TECHNICIAN+ | V1 |
| 15 | /maintenance/[id] | Maintenance detail | View and complete | TECHNICIAN+ | V1 |
| 16 | /investigations | Investigations list | Open items | QA_ENGINEER+ | V1 |
| 17 | /investigations/[id] | Investigation detail | Review and decide | QA_ENGINEER+ (decision QA_MANAGER+) | V1 |
| 18 | /documents | Certificates list | Search certificates | All | V1 |
| 19 | /reports | Reports | CSV exports | Per permission | V1 |
| 20 | /notifications | Notifications | Own notifications | All | V1 |
| 21 | /profile | Profile | Own details, MFA, password, logout all | All | V1 |
| 22 | /admin/users | User management | Manage accounts | ADMIN+ | V1 |
| 23 | /admin/users/new | Create user | Invite user | ADMIN+ | V1 |
| 24 | /admin/users/[id] | User detail | Edit, roles, sessions, activity | ADMIN+ | V1 |
| 25 | /admin/departments | Departments | Master data | QA_MANAGER+ | V1 |
| 26 | /admin/locations | Locations | Master data | QA_MANAGER+ | V1 |
| 27 | /admin/audit-logs | Audit log viewer | Review events | ADMIN+ | V1 |
| 28 | /admin/settings | Settings | Reminder windows, company name | SUPER_ADMIN, ADMIN | V1 |
| 29 | /403 | Forbidden | Access denied | Authenticated | V1 |
| 30 | /404 | Not found | Missing page | All | V1 |
| 31 | /500 | Server error | Unexpected error | All | V1 |
| 32 | /equipment/import | CSV import | Bulk equipment | QA_MANAGER+ | V1.1 |
| 33 | /calendar | Calibration calendar | Month view | All | V1.1 |
| 34 | /reports/pdf | PDF reports | Printable reports | Per permission | V1.1 |
