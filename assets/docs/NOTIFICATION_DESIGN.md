# ToolCare — Notification Design

## 1. Channels
V1: email only (SMTP). In-app notification list for the current user.

## 2. Notification Types
| Type | Trigger | Recipients |
|------|---------|-----------|
| CALIBRATION_DUE | next_due_date within 30, 14 or 7 days | Equipment owner, QA_ENGINEER and QA_MANAGER of the department |
| CALIBRATION_OVERDUE | next_due_date passed | Same as above plus QA_MANAGER |
| INVESTIGATION_OPENED | FAIL or conditional result | QA_MANAGER |
| MAINTENANCE_OPEN | corrective record created | Assigned technician and department head |
| ACCOUNT_ACTIVATION | Admin creates account | New user |
| PASSWORD_RESET | Reset requested | Account holder |
| ACCOUNT_LOCKED | Lockout | Account holder |

## 3. Scheduling
- A daily job at a configured time (default 07:00 local) evaluates due and overdue windows.
- Each reminder is recorded in the notifications table with a unique key (equipment, type, due date) to prevent duplicates.
- Job runs under a database advisory lock so only one instance sends.

## 4. Delivery
- Notifications queued in the database, sent by a worker loop.
- Retries: 3 attempts with exponential backoff, then marked FAILED and visible to ADMIN.
- Emails contain no certificate content and no sensitive detail beyond equipment code and due date.
- Links point to the application; users must sign in.

## 5. Preferences (V1.1)
Per-user opt-out for non-critical reminders. Overdue and investigation notices are not optional.

## 6. Templates
Plain text plus simple HTML. Company name and footer configurable. Language English in V1.

## 7. Failure Handling
SMTP outage does not block application use. A dashboard warning shows when the notification queue has failed items.
