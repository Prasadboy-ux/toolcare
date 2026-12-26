# ToolCare — Audit Log Design

## 1. Purpose
Provide an accountable, tamper-resistant trail of who did what, when, and to which record.

## 2. Events Logged
- Authentication: LOGIN_SUCCESS, LOGIN_FAILURE (no password value), LOGOUT, LOGOUT_ALL, ACCOUNT_LOCKED, PASSWORD_RESET_REQUESTED, PASSWORD_CHANGED, MFA_ENABLED, MFA_FAILED.
- Administration: USER_CREATED, USER_UPDATED, ROLE_CHANGED, USER_SUSPENDED, USER_ACTIVATED, USER_DELETED, SESSIONS_REVOKED, PASSWORD_RESET_SENT_BY_ADMIN.
- Master data: DEPARTMENT_*, LOCATION_*, EQUIPMENT_CREATED, EQUIPMENT_UPDATED, EQUIPMENT_DELETED, STATUS_CHANGED.
- Quality records: CALIBRATION_RECORDED, CALIBRATION_SUPERSEDED, INVESTIGATION_OPENED, INVESTIGATION_UPDATED, INVESTIGATION_DECIDED, MAINTENANCE_CREATED, MAINTENANCE_COMPLETED.
- Files: CERTIFICATE_UPLOADED, CERTIFICATE_DOWNLOADED, CERTIFICATE_WITHDRAWN.
- Authorization: ACCESS_DENIED (for sensitive permissions).
- Exports: EXPORT_CSV with filter summary.

## 3. Record Structure
| Field | Description |
|-------|-------------|
| id | Sequential BIGSERIAL |
| occurred_at | Server time, UTC |
| actor_user_id | Null for system actions |
| action | Event code |
| entity_type, entity_id | Target |
| ip_address | Client IP (as seen by the server) |
| request_id | Correlation ID |
| summary | JSON with changed fields (old and new values) excluding secrets |

## 4. Immutability Controls
- Application database role has INSERT and SELECT on audit_logs only.
- No update or delete API exists.
- Database trigger rejects UPDATE and DELETE on audit_logs as a second layer.
- Archival is a DBA procedure that copies to a read-only archive before any partition removal, with its own record.
- Periodic hash chaining (each row stores a hash of the previous row) is recommended for V1.1 (D-09).

## 5. Written in the Same Transaction
Audit rows are written in the same transaction as the change they describe. A change cannot commit without its audit row.

## 6. Access
- audit:read for SUPER_ADMIN and ADMIN.
- audit:export restricted to SUPER_ADMIN.
- Viewing audit logs is itself logged.

## 7. Retention
Default retention: 7 years or the company-defined period, whichever is longer (owner to confirm, D-10).

## 8. Sensitive Data Rules
Never log passwords, tokens, session IDs, MFA secrets, recovery codes or certificate file contents.
