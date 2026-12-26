# ToolCare — User Journeys

## J-01 Register a new instrument
1. QA_ENGINEER opens Equipment > New.
2. Enters required fields; equipment ID checked for uniqueness.
3. Sets calibration requirement and interval.
4. Saves. Status is set to AVAILABLE if a valid last calibration exists, otherwise CALIBRATION_DUE or OVERDUE based on rules.
5. Audit log entry created.

## J-02 Record a PASS calibration
1. QA_ENGINEER opens the equipment and selects Record calibration.
2. Enters date, provider, result PASS, findings, next due date.
3. Attaches certificate (optional at save, required before closing the event if the company policy requires it, configurable).
4. Saves. A new CalibrationRecord is created. Next due date updates the equipment.

## J-03 Record a FAIL calibration
1. QA_ENGINEER records result FAIL.
2. System sets equipment to OUT_OF_SERVICE and opens an Investigation.
3. QA_ENGINEER records affected measurement or product references and containment notes.
4. QA_MANAGER reviews and decides release, repair, or retirement.
5. Equipment leaves OUT_OF_SERVICE only through a recorded QA_MANAGER or ADMIN decision.

## J-04 Record CONDITIONAL / RESTRICTED USE
1. Result set to CONDITIONAL_RESTRICTED_USE with a restriction description.
2. Equipment status shows a restriction flag; it is not presented as unrestricted AVAILABLE.

## J-05 Log corrective maintenance
1. TECHNICIAN opens equipment > New maintenance (corrective).
2. Creates record; equipment becomes UNDER_MAINTENANCE.
3. Completes record with actions, parts and status; equipment returns to status derived from calibration.

## J-06 Respond to a calibration reminder
1. Email received 14 days before due date with a link.
2. User signs in, reaches the equipment, and records the calibration or schedules it.

## J-07 Admin creates an account
1. ADMIN opens Admin > Users > New.
2. Enters name, email, role, department. Account created in pending state.
3. System sends a single-use activation link; user sets password.
4. Account becomes active; audit log entry created.

## J-08 Password reset
1. User requests reset; the response is identical whether or not the account exists.
2. Single-use, time-limited token emailed.
3. Token used once; all existing sessions revoked.

## J-09 Admin revokes sessions
1. ADMIN selects a user and Revoke sessions.
2. Re-authentication required.
3. Sessions invalidated; action logged.

## J-10 Audit verification
1. ADMIN filters audit logs by user, action or date range.
2. Export of filtered records to CSV.
