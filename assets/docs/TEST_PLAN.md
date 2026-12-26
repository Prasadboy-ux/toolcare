# ToolCare — Test Plan

## 1. Test Levels
- Unit (Vitest): status derivation, validation schemas, permission matrix, due date math.
- Integration (Vitest with test database): API endpoints with authorization, transactions, audit row creation.
- Security tests: authorization matrix, IDOR, privilege escalation, rate limiting, upload validation.
- End-to-end (Playwright): critical workflows on desktop and mobile viewports.
- Manual exploratory: each release.

## 2. Coverage Targets
- Domain logic (status rules, calibration rules): 95% line and branch.
- Authorization policies: every permission in the matrix has an allow and a deny test.
- Overall: 80% line coverage as a floor, not a quality measure.

## 3. Acceptance Criteria

### Authentication (AC-AUTH)
- AC-AUTH-01 Valid credentials create a session and redirect to dashboard.
- AC-AUTH-02 Invalid credentials return INVALID_CREDENTIALS for unknown user and wrong password with the same message and similar response time.
- AC-AUTH-03 Five consecutive failures lock the account for 15 minutes.
- AC-AUTH-04 Password visibility toggle changes input type and updates its accessible label.
- AC-AUTH-05 Session expires after 30 minutes idle and after 12 hours absolute.
- AC-AUTH-06 Logout-all invalidates all sessions; next request returns UNAUTHENTICATED.
- AC-AUTH-07 Reset request returns 202 for existing and non-existing accounts with identical body.
- AC-AUTH-08 Reset token works once; a second use is rejected.
- AC-AUTH-09 Confirming reset revokes existing sessions.
- AC-AUTH-10 No public registration route exists (test requests to candidate paths return 404).
- AC-AUTH-11 MFA required for ADMIN; login without TOTP does not produce a full session.

### Admin account management (AC-ADM)
- AC-ADM-01 Only ADMIN or SUPER_ADMIN can create users.
- AC-ADM-02 ADMIN cannot assign SUPER_ADMIN (API returns FORBIDDEN).
- AC-ADM-03 Last active SUPER_ADMIN cannot be deactivated, demoted or deleted.
- AC-ADM-04 Deleting a user is soft and keeps audit entries referencing the user.
- AC-ADM-05 Role change without re-authentication returns REAUTH_REQUIRED.
- AC-ADM-06 Password hash never appears in any user response (automated scan of JSON fixtures).
- AC-ADM-07 Admin revocation terminates the target user's active sessions on next request.

### Equipment (AC-EQ)
- AC-EQ-01 Duplicate equipment code rejected with CONFLICT.
- AC-EQ-02 Soft-deleted equipment is hidden from lists and its code is still reserved.
- AC-EQ-03 Calibration-required equipment without interval is rejected.
- AC-EQ-04 Equipment list filters and pagination return consistent totals.

### Calibration (AC-CAL)
- AC-CAL-01 PASS updates last and next due dates and recalculates status.
- AC-CAL-02 FAIL sets OUT_OF_SERVICE, creates investigation, emits audit entries in the same transaction.
- AC-CAL-03 CONDITIONAL_RESTRICTED_USE without restriction text is rejected.
- AC-CAL-04 No API method updates or deletes a calibration record; attempts return 405.
- AC-CAL-05 Correction creates a superseding record and keeps the original unchanged (checksum compare).
- AC-CAL-06 Certificate upload does not change equipment status (test with a PASS-marked certificate and no record).
- AC-CAL-07 Release from OUT_OF_SERVICE by QA_ENGINEER is rejected; QA_MANAGER decision succeeds.

### Maintenance (AC-MNT)
- AC-MNT-01 Corrective open record sets UNDER_MAINTENANCE.
- AC-MNT-02 Completed record cannot be edited (returns CONFLICT).
- AC-MNT-03 Preventive record does not change status in V1.

### Certificates (AC-CRT)
- AC-CRT-01 Files with mismatched magic bytes are rejected.
- AC-CRT-02 Oversized files rejected at proxy and application.
- AC-CRT-03 Download without permission returns FORBIDDEN, even with a known ID.
- AC-CRT-04 Stored filenames are random; original name not used in path.
- AC-CRT-05 SVG and HTML uploads rejected.

### Audit (AC-AUD)
- AC-AUD-01 Every state-changing endpoint produces an audit row (automated endpoint coverage check).
- AC-AUD-02 Audit rows contain no password, token or session data (scan test).
- AC-AUD-03 Application role cannot UPDATE or DELETE audit_logs (DB-level test).

### Dashboard (AC-DSH)
- AC-DSH-01 Each KPI equals a direct SQL count in the test fixture.
- AC-DSH-02 Compliance % shows n/a when denominator is zero.
- AC-DSH-03 Empty database shows zero values and empty states, no sample data.

### Responsive UI (AC-UI)
- AC-UI-01 Core flows usable at 375 px, 768 px and 1280 px widths.
- AC-UI-02 Status is conveyed by text and icon, not color alone.
- AC-UI-03 Keyboard can complete login, record calibration and logout.

### Cross-user access (AC-XUA)
- AC-XUA-01 TECHNICIAN cannot read calibration results beyond their permission (negative tests per endpoint).
- AC-XUA-02 IDOR tests on every /{id} endpoint with another user's session.

## 4. Test Data
Seeded fixtures with fictional data. No production data in test environments.

## 5. Tools
Vitest, Playwright, a database test container, OWASP ZAP baseline scan on staging (recommended).

## 6. Release Gates
- All P0 and P1 tests pass.
- No open critical or high security findings.
- Coverage floor met.
- UAT sign-off recorded (UAT_PLAN.md).
- Successful restore test (BACKUP_RECOVERY_PLAN.md).
A successful build alone is not a release criterion.
