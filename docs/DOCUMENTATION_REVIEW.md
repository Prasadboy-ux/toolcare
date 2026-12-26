# ToolCare — Documentation Review, Assumptions and Decisions

## 1. Documentation Status
Documentation package v0.1 is complete for owner review. No application code has been written. Documentation is not final until the decisions below are resolved.

## 2. Consistency Cross-Check
| Check | Result |
|-------|--------|
| Roles identical across PRD, AUTH, DATABASE and API | Consistent (six roles) |
| Statuses identical across PRD, DATABASE, API, UI and DASHBOARD | Consistent (five statuses) |
| Calibration results identical across PRD, DATABASE and API | Consistent (PASS, FAIL, CONDITIONAL_RESTRICTED_USE) |
| Calibration records never overwritten | Consistent in PRD, DATABASE, API, AUDIT and TEST_PLAN (AC-CAL-04, AC-CAL-05) |
| MFA requirement | Resolved: mandatory for admins, optional others in V1 (D-03). Earlier mention of "optional for all" adjusted in PRD and FEATURE_ROADMAP |
| Status rules | Defined once in DATABASE_DESIGN section 7; referenced from ARCHITECTURE and PRD |
| Permission matrix | Defined in AUTHENTICATION_AUTHORIZATION section 2.2; API endpoints reference the same permission names |
| Equipment soft delete vs unique code | Consistent: code reserved after soft delete (DATABASE, TEST AC-EQ-02) |
| Certificate upload does not change status | Consistent (PRD FR-CAL-08, FILE_STORAGE, TEST AC-CAL-06) |
| Dashboard fake data | Prohibited in DASHBOARD_DESIGN and TEST AC-DSH-03 |

Known gap to close before implementation: the equipment-level "release" permission for QA_ENGINEER is set to deny in the matrix; the investigation decision is QA_MANAGER and ADMIN. Confirm this matches the company's approval chain (D-11).

## 3. Assumptions Register
| ID | Assumption | Impact if wrong |
|----|-----------|-----------------|
| A-01 | V1 serves one company on one deployment (no multi-tenant SaaS) | Data model and auth scope change |
| A-02 | All read-capable roles see all departments in V1 | Object-level scoping needed |
| A-03 | Pilot company uses English-language records in V1 | Localization effort |
| A-04 | Default time zone Asia/Jakarta | Due-date display changes |
| A-05 | OWASP ASVS Level 2 is the target baseline | Security effort may increase |
| A-06 | 99.5% availability target during working hours | Infrastructure choice |
| A-07 | Certificates are PDF, JPEG or PNG only | Additional formats needed |
| A-08 | Open preventive maintenance does not change status in V1 | Status rules change |
| A-09 | Team size and availability to be defined; no duration estimates given | Schedule unknown |
| A-10 | Email delivery is available through company SMTP | Reminders unavailable without an alternative |
| A-11 | Calibration providers are external to ToolCare; no provider integration in V1 | Scope change |
| A-12 | Acceptance criteria are entered by the company per instrument | Vendor defaults would be wrong |

## 4. Open Decisions
| ID | Decision | Recommended option | Owner |
|----|----------|-------------------|-------|
| D-01 | Single-company or multi-tenant architecture | Single-company V1 | Owner |
| D-02 | Auth.js credentials with database sessions | Approve | Tech Lead |
| D-03 | MFA scope in V1 | Mandatory admins, optional others | Owner |
| D-04 | Re-authentication window | 5 minutes | Owner |
| D-05 | Hosting location and provider | Company server or private cloud | IT |
| D-06 | Certificate storage | Private volume now, S3-compatible later | IT |
| D-07 | Commercial model | Undecided; no pricing in documentation | Owner |
| D-08 | Third-party penetration test before production | Recommended | Owner |
| D-09 | Audit log hash chaining | Defer to V1.1 | Tech Lead |
| D-10 | Audit and certificate retention period | Company policy, minimum 7 years | QA_MANAGER |
| D-11 | Approval chain for releasing out-of-service equipment | QA_MANAGER or ADMIN | QA_MANAGER |
| D-12 | Whether a certificate is required before closing a calibration | Configurable per company | QA_MANAGER |

## 5. Known Risks of the Documentation
- Several decisions above depend on company policy that is not yet known.
- Competitor and market sections contain no verified facts.
- Requirements written from a product brief, not from interviews with users.

## 6. Recommended Next Step
Owner reviews this package, resolves D-01 to D-12, and validates personas with two or three real QA users before development phase P1 starts.
