# ToolCare — Backup and Recovery Plan

## 1. Objectives
- Recovery Point Objective (RPO): 24 hours maximum (target; owner to confirm).
- Recovery Time Objective (RTO): 8 business hours (target; owner to confirm).

## 2. What Is Backed Up
- PostgreSQL database (full daily, WAL archiving recommended for point-in-time recovery).
- Certificate storage volume (incremental daily, full weekly).
- Configuration templates (not secrets) and deployment artifacts.
- Secrets are backed up through the company's secrets management process, separately.

## 3. Schedule
| Item | Frequency | Retention |
|------|-----------|-----------|
| DB full dump | Daily 01:00 | 30 days |
| DB WAL archive | Continuous | 14 days |
| Certificates | Daily incremental, weekly full | 90 days |
| Monthly archive copy | Monthly | 7 years or company policy |

## 4. Storage
- Backups on separate storage from the production server.
- At least one copy off-site or in a separate physical location.
- Backups encrypted at rest; encryption keys stored separately from backups.

## 5. Verification
- Automated restore of the latest backup into a test instance weekly, with a row count comparison.
- Quarterly full restore drill including certificate files.
- Results recorded in the operations log.

## 6. Recovery Procedure
1. Declare incident; freeze writes.
2. Identify recovery point.
3. Restore database to a new instance; verify audit log continuity.
4. Restore certificate volume to matching point.
5. Run integrity checks: calibration record count, certificate hash sample check against stored SHA-256.
6. Repoint application; run smoke tests.
7. Notify users of data loss window, if any, and record in an incident report.

## 7. Integrity Checks After Recovery
- Certificate SHA-256 values match the database.
- No calibration records older than the recovery point are missing (compare against last known count).
- Audit log has no gap in sequence where the sequence should be continuous (gaps are reported, not hidden).

## 8. Responsibilities
IT administrator owns execution; QA_MANAGER approves the recovery point for quality records.
