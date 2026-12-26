# ToolCare — API Specification

Base path: `/api/v1`. JSON request and response bodies. Times in ISO 8601 UTC.

## 1. Conventions
- Authentication: session cookie (HttpOnly, Secure, SameSite=Strict in production).
- CSRF: double-submit token header `X-CSRF-Token` on all state-changing requests.
- Pagination: `?page=1&pageSize=25` (max 100). Response includes `meta.total`.
- Filtering and sorting via explicit allow-listed query parameters.

## 2. Error Envelope
```json
{ "error": { "code": "VALIDATION_FAILED", "message": "Request is invalid.", "details": [ { "field": "equipmentCode", "issue": "required" } ], "requestId": "..." } }
```
Standard codes: VALIDATION_FAILED, UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, CONFLICT, RATE_LIMITED, REAUTH_REQUIRED, INTERNAL_ERROR.
Login failures always return `INVALID_CREDENTIALS` regardless of cause.

## 3. Authentication
| Method | Path | Auth | Notes |
|--------|------|------|-------|
| POST | /auth/login | Public | Rate limited; generic error |
| POST | /auth/logout | Session | Current session |
| POST | /auth/logout-all | Session | Revoke all sessions for the user |
| POST | /auth/password-reset/request | Public | Always returns 202 |
| POST | /auth/password-reset/confirm | Public | Single-use token |
| POST | /auth/activate | Public | Activation token; sets password |
| POST | /auth/mfa/verify | Session (pending) | TOTP |
| GET | /auth/me | Session | Current user and permissions |

## 4. Admin: Users
| Method | Path | Permission | Notes |
|--------|------|-----------|-------|
| GET | /admin/users | user:read | Filter by status, role, department |
| POST | /admin/users | user:create | Creates PENDING user, sends activation |
| GET | /admin/users/{id} | user:read | No password hash ever returned |
| PATCH | /admin/users/{id} | user:update | Role change requires re-auth |
| POST | /admin/users/{id}/suspend | user:suspend | Re-auth required |
| POST | /admin/users/{id}/activate | user:update | |
| DELETE | /admin/users/{id} | user:delete | Soft delete; re-auth; blocked for last SUPER_ADMIN |
| POST | /admin/users/{id}/revoke-sessions | user:revoke_sessions | Re-auth required |
| POST | /admin/users/{id}/reset-password | user:reset_password | Sends reset link |
| GET | /admin/users/{id}/activity | audit:read | Actor and target views |

## 5. Departments and Locations
Standard CRUD under `/departments` and `/locations` with permissions `department:*` and `location:*`. Delete blocked when referenced.

## 6. Equipment
| Method | Path | Permission |
|--------|------|-----------|
| GET | /equipment | equipment:read |
| POST | /equipment | equipment:create |
| GET | /equipment/{id} | equipment:read |
| PATCH | /equipment/{id} | equipment:update |
| DELETE | /equipment/{id} | equipment:delete (soft) |
| GET | /equipment/{id}/history | equipment:read |
| GET | /equipment/export.csv | equipment:export |

Request example (POST /equipment):
```json
{
  "equipmentCode": "MT-0042",
  "name": "Digital Micrometer 0-25 mm",
  "categoryId": "uuid",
  "departmentId": "uuid",
  "locationId": "uuid",
  "calibrationRequired": true,
  "calibrationIntervalDays": 365,
  "acceptanceCriteria": "Company-defined text"
}
```
Response: `201 Created` with the equipment resource, computed `currentStatus`.

## 7. Calibration
| Method | Path | Permission |
|--------|------|-----------|
| GET | /equipment/{id}/calibrations | calibration:read |
| POST | /equipment/{id}/calibrations | calibration:record |
| POST | /calibrations/{id}/supersede | calibration:correct |
| GET | /calibrations/{id} | calibration:read |
| GET | /calibrations/due?days=30 | calibration:read |

Request example:
```json
{
  "performedOn": "2026-12-01",
  "providerName": "Accredited provider name (company data)",
  "providerReference": "CERT-2026-0001",
  "result": "PASS",
  "findings": "Within company criteria",
  "nextDueDate": "2027-12-01",
  "certificateId": "uuid"
}
```
A FAIL response includes `"investigationId"` and `"equipmentStatus": "OUT_OF_SERVICE"`.

## 8. Investigations
| Method | Path | Permission |
|--------|------|-----------|
| GET | /investigations | investigation:read |
| PATCH | /investigations/{id} | investigation:update |
| POST | /investigations/{id}/decision | investigation:decide (QA_MANAGER, ADMIN) |

## 9. Maintenance
| Method | Path | Permission |
|--------|------|-----------|
| GET | /equipment/{id}/maintenance | maintenance:read |
| POST | /equipment/{id}/maintenance | maintenance:create |
| PATCH | /maintenance/{id} | maintenance:update (blocked when COMPLETED) |
| POST | /maintenance/{id}/complete | maintenance:complete |

## 10. Certificates
| Method | Path | Permission |
|--------|------|-----------|
| POST | /certificates | certificate:upload (multipart, one file) |
| GET | /certificates/{id}/download | certificate:read (streamed, authorized) |
| DELETE | /certificates/{id} | certificate:delete (logical; QA_MANAGER and ADMIN only) |

## 11. Dashboard
| GET | /dashboard/summary | dashboard:read |
| GET | /dashboard/trends?months=12 | dashboard:read |
| GET | /dashboard/departments | dashboard:read |

## 12. Audit
| GET | /audit-logs | audit:read (filter by actor, action, entity, date) |
| GET | /audit-logs/export.csv | audit:export |

## 13. Notifications
| GET | /notifications | notification:read (own) |
| POST | /notifications/test | ADMIN only, sends to admin's own email |

## 14. Health
| GET | /health | Public, returns no version details beyond status |

## 15. Rate Limits
- Login: 5 attempts per account per 15 minutes; 20 per IP per 15 minutes.
- Password reset request: 3 per account per hour.
- General authenticated API: 300 requests per minute per user.
Exact values configurable; these are defaults for testing.

## 16. Versioning
Breaking changes move to /api/v2. Additive changes do not require a version change.
