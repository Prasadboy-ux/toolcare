# ToolCare — File Storage Design

## 1. Scope
Certificates (calibration and maintenance evidence) and supporting documents.

## 2. Storage Adapter
An interface with `put`, `get`, `delete`, `exists`. V1 implementation: private directory on a dedicated volume, outside the web root. Optional implementation: S3-compatible private bucket with server-side encryption.

## 3. Upload Flow
1. Client uploads multipart with one file.
2. Server enforces max size (default 10 MB) at the proxy and the application.
3. Server reads magic bytes and verifies MIME type matches an allowed type: PDF, JPEG, PNG.
4. Server computes SHA-256 of the content.
5. File written to a random storage key (UUID-based path with sharded directories). Original filename kept only as metadata.
6. Certificate row created in the same transaction as the calibration record; if the transaction fails, the file is removed.
7. Duplicate detection by SHA-256 produces a warning, not an automatic link.

## 4. Download Flow
- Every download is authorized with the certificate:read permission and object-level checks.
- Response headers: Content-Disposition attachment with sanitized filename, X-Content-Type-Options nosniff, Cache-Control private no-store.
- Files are streamed; no public URLs exist.

## 5. Validation Rules
- Allowed: application/pdf, image/jpeg, image/png.
- Rejected: archives, executables, SVG (can contain scripts), HTML.
- PDFs with embedded JavaScript are flagged for review in V1.1 (not blocked in V1; documented risk).

## 6. Retention and Deletion
- Certificates are logically deleted only by QA_MANAGER or ADMIN, and the logical delete is audit-logged.
- Physical deletion only after the company-defined retention period, run by an admin procedure (not automatic in V1).
- Calibration records referencing a logically deleted certificate display "certificate withdrawn" and keep the metadata.

## 7. Backup
Included in the backup process described in BACKUP_RECOVERY_PLAN.md, with the same retention as the database.

## 8. Open Items
- Retention period value (owner decision).
- Object storage choice (D-06).
