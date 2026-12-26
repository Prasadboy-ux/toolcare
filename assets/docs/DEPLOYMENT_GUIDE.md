# ToolCare — Deployment Guide

## 1. Environments
| Environment | Purpose | Data |
|-------------|---------|------|
| Development | Engineers' machines | Fictional seed |
| Staging | Pre-release testing and UAT | Anonymized or fictional |
| Production | Company use | Real company data |

## 2. Infrastructure (recommended, not fixed)
- Linux server or VM on company infrastructure or a private cloud.
- Reverse proxy with TLS (certificates managed by the company's IT).
- PostgreSQL 16 on a separate service or the same host with dedicated disk.
- Dedicated volume for certificate storage.
- SMTP relay approved by IT.

## 3. Configuration
All configuration through environment variables validated at startup (see .env.example at implementation). Required values include database URL, session secret, encryption key for MFA secrets, SMTP settings, storage path, company name and time zone. Values are never printed in logs.

## 4. Release Procedure
1. Tag release, build artifacts, run CI.
2. Take a database backup and verify it.
3. Apply migrations in a maintenance window.
4. Deploy application.
5. Run health check and smoke tests (login, equipment list, dashboard).
6. Monitor logs for 24 hours.
7. Record release in CHANGELOG and RELEASE_CHECKLIST.

## 5. Rollback
- Application: redeploy previous artifact.
- Database: migrations are forward-only; rollback uses backup restore procedure in BACKUP_RECOVERY_PLAN.md. Destructive migrations require a two-step release.

## 6. Monitoring
- Health endpoint checked every minute.
- Log alerts for repeated authentication failures and 5xx responses.
- Disk usage alert for database and certificate volumes.

## 7. Access Control for Operations
Server access via named accounts with SSH keys; no shared credentials. Operational changes recorded in the IT change log.

## 8. Open Items
Hosting location and provider (D-05).
