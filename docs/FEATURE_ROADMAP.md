# ToolCare — Feature Roadmap by Release

## V1 (MVP)
- Authentication (login, lockout, reset, sessions, logout all)
- Admin user management with RBAC
- Department and location master data
- Equipment register with status
- Calibration recording, history, results (PASS, FAIL, CONDITIONAL_RESTRICTED_USE)
- Investigation record on FAIL
- Corrective and preventive maintenance records
- Certificate upload and retrieval
- Dashboard (metrics in DASHBOARD_DESIGN.md)
- CSV export
- Audit log viewer and immutable storage
- Email reminders (configurable windows)

## V1.1
- PDF reports (calibration certificate register, equipment status report)
- Optional TOTP MFA extended to all roles where not yet enabled (see D-03)
- Bulk import of equipment from CSV with validation preview
- Calibration calendar view

## V1.2
- Indonesian language UI
- Richer investigation workflow with approval steps
- Equipment attachments beyond certificates (manuals, photos)
- Improved notification digests

## Future
- Machine and factory equipment management
- Traceability linking instruments to product batches
- Integration with external calibration providers
- Multi-site tenancy and SaaS hosting
- Native mobile apps
- Barcode and QR label generation (scope to be decided separately)
