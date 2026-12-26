# ToolCare — Authentication and Authorization

## 1. Authentication
### 1.1 Credentials
- Identifier: email or username, case-insensitive.
- Password: minimum 12 characters, checked against a breached-password list where available, no composition rules that reduce strength (NIST SP 800-63B approach).
- Hashing: Argon2id with parameters tuned on the target server, stored with salt in the hash string.

### 1.2 Login Flow
1. Receive identifier and password.
2. Look up account. Always perform a password hash verification (dummy verification if the account does not exist) to avoid timing differences.
3. Check throttling state. If locked, return generic INVALID_CREDENTIALS.
4. On success, if MFA is enabled for the user, create a pending session that only allows MFA verification.
5. Create a server-side session with an ID of at least 128 bits of randomness; store a hash of the token in the database.
6. Set cookie: HttpOnly, Secure, SameSite=Strict, Path=/.
7. Log LOGIN_SUCCESS to the audit log.

### 1.3 Throttling and Lockout
- Per account: after 5 consecutive failures, lock for 15 minutes; each further lock doubles, capped at 1 hour.
- Per IP: rate limit defined in API_SPECIFICATION.md.
- Lockout notifications sent to the user email, without revealing the reason to the requester.
- Administrators can unlock accounts; the action is audited.

### 1.4 Session Management
- Idle timeout: 30 minutes (configurable).
- Absolute timeout: 12 hours (configurable).
- Session rotation on login and on privilege change.
- Logout invalidates the session server-side.
- Logout all revokes every session of the user.
- Admin revocation takes effect on the next request.

### 1.5 Password Reset
- Request always returns the same response.
- Token: 256-bit random, stored as hash, valid 30 minutes, single use.
- Confirming a reset revokes all sessions for the user.
- New password cannot equal the last 5 passwords (stored as hashes).

### 1.6 Multi-Factor Authentication
- V1: TOTP, mandatory for SUPER_ADMIN and ADMIN; optional for others (Decision D-03).
- Recovery codes: 10 single-use codes, shown once, stored hashed.
- Secret encrypted at rest with a key from the environment.

### 1.7 Account Activation
Created by an administrator. Single-use activation token valid 72 hours. Activation sets the password and moves the user to ACTIVE.

## 2. Authorization
### 2.1 RBAC Model
Roles: SUPER_ADMIN, ADMIN, QA_MANAGER, QA_ENGINEER, TECHNICIAN, VIEWER.
Permissions are named capabilities (e.g. equipment:create). Roles map to permissions in the database so the mapping is auditable and changeable through migrations, not runtime UI.

### 2.2 Role-Permission Matrix
| Permission | SUPER_ADMIN | ADMIN | QA_MANAGER | QA_ENGINEER | TECHNICIAN | VIEWER |
|---|---|---|---|---|---|---|
| user:create / update / suspend | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| user:delete | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| role:assign SUPER_ADMIN | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| role:assign other roles | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| user:revoke_sessions / reset_password | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| department / location manage | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ |
| equipment:create / update | ✔ | ✔ | ✔ | ✔ | ✘ | ✘ |
| equipment:delete | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ |
| equipment:read | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| calibration:record | ✔ | ✔ | ✔ | ✔ | ✘ | ✘ |
| calibration:correct | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ |
| calibration:read | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| investigation:update | ✔ | ✔ | ✔ | ✔ | ✘ | ✘ |
| investigation:decide | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ |
| maintenance:create / update / complete | ✔ | ✔ | ✔ | ✔ | ✔ | ✘ |
| maintenance:read | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| certificate:upload | ✔ | ✔ | ✔ | ✔ | ✔ | ✘ |
| certificate:read | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| certificate:delete | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ |
| dashboard:read | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| audit:read | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| audit:export | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| equipment:export | ✔ | ✔ | ✔ | ✔ | ✘ | ✔ |

### 2.3 Enforcement Rules
- Every API endpoint declares its required permission in code; a CI check fails when an endpoint lacks one.
- Object-level checks: a user with a department scope (future) cannot read other departments. In V1 all read-capable roles see all departments (assumption A-02).
- The UI hides controls for convenience only; the server is the authority.
- Denied requests return FORBIDDEN and are audit-logged at a sampled or full rate (configurable).

### 2.4 Privilege Escalation Protections
- Users cannot change their own role or status.
- ADMIN cannot create or assign SUPER_ADMIN.
- ADMIN cannot modify a SUPER_ADMIN account.
- Role changes require re-authentication and create audit entries with old and new values.
- Last active SUPER_ADMIN guard in the service layer and a database check at commit.

### 2.5 Re-Authentication
Required within the last 5 minutes for: role change, suspension, deletion, session revocation, password reset initiation for others, audit export, and investigation release decisions.

## 3. Account Safeguards Summary
- No public registration.
- No password hash in any response.
- No account enumeration from login, reset or activation.
- Soft deletion for accounts with audit preserved.
