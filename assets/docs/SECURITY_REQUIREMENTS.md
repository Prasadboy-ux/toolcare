# ToolCare — Security Requirements and Threat Model

## 1. Security Objectives
- Confidentiality of calibration data, certificates and account information.
- Integrity of calibration and maintenance records.
- Availability of the system during working hours.
- Accountability through immutable audit trails.

## 2. Assets
| Asset | Sensitivity |
|-------|-------------|
| User credentials and sessions | High |
| Calibration and investigation records | High (quality evidence) |
| Certificates (PDF, images) | Medium to High |
| Audit logs | High |
| Configuration secrets (DB, SMTP, keys) | Critical |

## 3. Threat Model (STRIDE summary)
| Threat | Example | Mitigation | Residual risk |
|--------|---------|-----------|---------------|
| Spoofing | Credential stuffing | Throttling, MFA for admins, breach check | Medium |
| Spoofing | Stolen session cookie | HttpOnly/Secure cookies, rotation, idle timeout | Low |
| Tampering | Editing past calibration | Append-only table, DB role without UPDATE | Low |
| Tampering | Forged CSRF on state changes | CSRF token, SameSite=Strict | Low |
| Repudiation | Admin denies change | Immutable audit log with actor and request ID | Low |
| Information disclosure | Account enumeration | Generic responses | Low |
| Information disclosure | Direct access to certificate files | Private storage, authorized streaming | Low |
| Information disclosure | Verbose error leakage | Stable error envelope, no stack traces | Low |
| Denial of service | Login flooding | Rate limits, lockout | Medium |
| Elevation of privilege | ADMIN creates SUPER_ADMIN | Service-layer checks, tests | Low |
| Elevation of privilege | IDOR on equipment or certificates | Object-level authorization tests | Low |
| Malicious upload | Script in PDF/image | Type and signature validation, no execution, download as attachment | Medium |
| Supply chain | Vulnerable dependency | Lockfile, dependency audit in CI | Medium |

## 4. Security Requirements
- SEC-01 All traffic over TLS 1.2 or higher.
- SEC-02 Security headers: Content-Security-Policy, Strict-Transport-Security, X-Content-Type-Options, Referrer-Policy, frame-ancestors none.
- SEC-03 Input validation with Zod on every endpoint.
- SEC-04 Output encoding by React by default; no unsafe HTML rendering of user input.
- SEC-05 Parameterized queries only (Prisma); no raw SQL with interpolated input.
- SEC-06 Secrets via environment variables or a secrets manager; never in source.
- SEC-07 Dependency vulnerability scanning in CI; high-severity findings block release.
- SEC-08 Least-privilege database role for the application (no DDL at runtime).
- SEC-09 Audit log table protected from UPDATE and DELETE at the database role level.
- SEC-10 File uploads: maximum size, MIME and magic-number validation, random storage keys, no execution.
- SEC-11 Error responses contain no stack traces or internal identifiers.
- SEC-12 Logs must not contain passwords, tokens, session IDs or full certificate contents.
- SEC-13 Admin pages protected on both client and server.
- SEC-14 Password reset and activation tokens stored hashed and single use.
- SEC-15 Security review before V1 release (see RELEASE_CHECKLIST.md).

## 5. Out of Scope (V1)
- Hardware security modules.
- Formal penetration test by a third party (recommended before production; owner decision D-08).
- Data loss prevention tooling.

## 6. Compliance Note
Security controls described here support record integrity expectations of quality standards. They do not themselves establish compliance.
