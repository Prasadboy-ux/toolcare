# ToolCare — User Acceptance Testing Plan

## 1. Objectives
Confirm the software matches real workflows at the pilot company and that users can complete critical tasks without guidance beyond a short training session.

## 2. Participants
- QA_ENGINEER (2), QA_MANAGER (1), TECHNICIAN (2), VIEWER (1), ADMIN (1). Names assigned by the owner.

## 3. Environment
Staging with anonymized or fictional data first; then a pilot environment with company data only after security sign-off.

## 4. Scenarios
| ID | Scenario | Pass criteria |
|----|----------|---------------|
| UAT-01 | Register 10 real instruments | All fields saved; codes unique; statuses correct |
| UAT-02 | Record a PASS calibration with certificate | Due date updated; certificate retrievable in under 1 minute |
| UAT-03 | Record a FAIL calibration | Instrument blocked; investigation visible; QA_MANAGER release works |
| UAT-04 | Log corrective maintenance on a tablet | Status updated; record readable afterward |
| UAT-05 | Admin creates a user and deactivates another | Audit entries present; deactivated user cannot sign in |
| UAT-06 | Password reset | Works end to end |
| UAT-07 | Dashboard review with real data | Numbers match a manual count by QA |
| UAT-08 | Reminder email received | Correct due date and equipment code |

## 5. Defect Severity
- Critical: data loss, wrong status shown as available, security bypass.
- High: workflow blocked without workaround.
- Medium: workaround exists.
- Low: cosmetic.
No release with open Critical or High defects.

## 6. Sign-off
Signed by the owner and QA_MANAGER, dated, stored with the release record.
