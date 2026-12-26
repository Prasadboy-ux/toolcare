# ToolCare — Product Requirements Document (PRD)

**Version:** 0.1 (Draft for owner review)
**Status:** Documentation phase. No application code is written.
**Tagline:** Know your equipment. Control your calibration.

## 1. Problem Statement
Manufacturing companies track measuring instruments and production equipment in spreadsheets, paper logs and scattered PDF certificates. Calibration due dates are missed, certificates cannot be found during audits, and failed calibrations are not linked to investigations of affected measurements or products.

## 2. Product Vision
ToolCare is a reliable, professional web platform that gives QA and maintenance teams one trusted record of every measuring instrument: what it is, where it is, when it was last calibrated and whether it can be used today.

## 3. Goals (V1)
- G1: One register of measuring instruments with a single source of truth for status.
- G2: Calibration scheduling, recording and history that never overwrites past records.
- G3: Certificate attachment and retrieval linked to the calibration event.
- G4: Preventive and corrective maintenance records.
- G5: Status derived from data so out-of-service or overdue equipment is never shown as available.
- G6: Dashboard metrics computed only from database records.
- G7: Secure, admin-controlled user management with role-based access.

## 4. Non-Goals (V1)
- Public self-registration.
- Machine/production line management (planned for future releases).
- Automated calibration by hardware integration.
- Automatic compliance certification or accreditation claims.
- Multi-tenant SaaS hosting for many companies (see assumption A-01).
- Native mobile apps (responsive web only).
- Inventory, procurement or purchasing.

## 5. Target Users
Summarized here; detail in USER_PERSONAS.md. QA Engineers, QA Managers, Technicians, Department Heads (as Viewers), and Administrators.

## 6. Functional Requirements

### 6.1 Authentication and Account Management
- FR-AUTH-01 Login with email or username and password.
- FR-AUTH-02 Password visibility toggle on the login form.
- FR-AUTH-03 Rate limiting per IP and per account; progressive throttling after repeated failures.
- FR-AUTH-04 Generic error messages ("Invalid credentials") that do not reveal whether an account exists.
- FR-AUTH-05 Secure password reset by time-limited, single-use token sent to the registered email.
- FR-AUTH-06 Session expiry (idle and absolute timeouts).
- FR-AUTH-07 Logout of the current session and logout of all sessions.
- FR-AUTH-08 TOTP-based MFA: mandatory for SUPER_ADMIN and ADMIN, optional for other roles in V1 (see Decision D-03).
- FR-AUTH-09 No public signup page or public registration endpoint.
- FR-ADM-01 Administrators create, edit, activate, deactivate, suspend, and soft-delete accounts.
- FR-ADM-02 Administrators assign roles and departments.
- FR-ADM-03 Administrators revoke active sessions and trigger password resets.
- FR-ADM-04 Sensitive administrative actions require re-authentication.
- FR-ADM-05 The last active SUPER_ADMIN cannot be deactivated, demoted or deleted.

### 6.2 Equipment Register
- FR-EQ-01 Create, view, edit and soft-delete equipment.
- FR-EQ-02 Fields: equipment ID (unique), name, category, serial number, manufacturer, model, department, location, purchase date, owner, calibration required (yes/no), calibration interval, last calibration date, next due date, status.
- FR-EQ-03 Equipment ID is unique and cannot be reused after soft deletion.
- FR-EQ-04 Equipment list with search, filter by status, department, category and location, with pagination.
- FR-EQ-05 Equipment detail page shows calibration history, maintenance history and certificates.

### 6.3 Calibration Management
- FR-CAL-01 Schedule upcoming calibrations per equipment.
- FR-CAL-02 Record a calibration event: date, provider, result, findings, remarks, certificate attachment, next due date.
- FR-CAL-03 Results: PASS, FAIL, CONDITIONAL_RESTRICTED_USE.
- FR-CAL-04 Historical calibration records are never overwritten or hard-deleted. Corrections create a superseding record that references the original.
- FR-CAL-05 A FAIL result automatically opens an Investigation record and places the equipment in OUT_OF_SERVICE until released by a QA_MANAGER or ADMIN.
- FR-CAL-06 Investigations record affected measurements or products where applicable (free-text reference, not an automated traceability engine in V1).
- FR-CAL-07 Acceptance criteria are configured per equipment. ToolCare contains no universal tolerance values.
- FR-CAL-08 Uploading a certificate never changes equipment status or results automatically.

### 6.4 Maintenance Management
- FR-MNT-01 Record preventive and corrective maintenance as separate types.
- FR-MNT-02 Fields: type, equipment, date, description, technician, findings, actions taken, parts replaced, completion status, supporting documents.
- FR-MNT-03 An open corrective maintenance record moves equipment to UNDER_MAINTENANCE.
- FR-MNT-04 Maintenance records are not hard-deleted once completed.

### 6.5 Equipment Status
- FR-STS-01 Statuses: AVAILABLE, CALIBRATION_DUE, OVERDUE, UNDER_MAINTENANCE, OUT_OF_SERVICE.
- FR-STS-02 Status is derived from rules (see DATABASE_DESIGN.md section 7) and stored with a change history.
- FR-STS-03 Equipment that is OUT_OF_SERVICE, UNDER_MAINTENANCE, OVERDUE or CALIBRATION_DUE is never shown as AVAILABLE.

### 6.6 Certificates and Documents
- FR-CRT-01 Upload PDF, JPG and PNG certificates up to a configured size limit (default 10 MB).
- FR-CRT-02 Certificates are linked to a calibration or maintenance record.
- FR-CRT-03 Files are validated by type and content signature, renamed on storage, and never served from a public path.

### 6.7 Dashboard and Reporting
- FR-DSH-01 Metrics listed in DASHBOARD_DESIGN.md, each computed from database records.
- FR-DSH-02 Export of equipment register and calibration schedule to CSV in V1; PDF reports in V1.1.

### 6.8 Audit and Notifications
- FR-AUD-01 All create, update, delete, login, permission and status-change actions are logged.
- FR-NOT-01 Email reminders for calibrations due within configurable windows (default 30, 14, 7 days) and overdue notices.

## 7. Non-Functional Requirements
- NFR-01 Security: OWASP ASVS Level 2 as the target baseline (assumption A-05).
- NFR-02 Performance: list pages load within 2 seconds at 5,000 equipment records on the reference server (to be validated in testing).
- NFR-03 Availability: target 99.5% during business hours for V1 (assumption A-06).
- NFR-04 Accessibility: WCAG 2.1 AA target for core workflows.
- NFR-05 Responsiveness: supported on desktop, tablet and mobile browsers.
- NFR-06 Data integrity: referential constraints, append-only audit logs, and transactional status changes.
- NFR-07 Maintainability: TypeScript strict mode, modular architecture, documented APIs.
- NFR-08 Backup: daily automated backups, documented restore procedure (BACKUP_RECOVERY_PLAN.md).

## 8. Constraints and Assumptions
See the assumption register in DOCUMENTATION_REVIEW.md.

## 9. Success Metrics (to be baselined)
- Share of calibrations recorded on or before due date.
- Time to retrieve a certificate during an audit simulation.
- Count of equipment shown AVAILABLE while overdue (target: zero, verified by tests).
These are targets to validate with the pilot company; no baseline figures are claimed.

## 10. Release Scope Summary
V1 covers sections 6.1 to 6.8 except items explicitly deferred in FEATURE_ROADMAP.md.
