/**
 * Password policy (AUTHENTICATION_AUTHORIZATION.md section 1.1, NIST SP 800-63B):
 * - Minimum 12 characters, maximum 128 characters.
 * - No arbitrary composition rules that reduce strength.
 * - Rejects known common breached passwords via a compact offline list (no external API calls).
 */

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

// Offline sample of common breached / predictable >=12-char passwords and base words.
const COMMON_BREACHED_PASSWORDS = new Set([
  '123456789012',
  '1234567890123',
  '1234567890123456',
  'password1234',
  'password12345',
  'password123456',
  'qwertyuiop12',
  'qwertyuiopas',
  'administrator',
  'letmein12345',
  'welcome12345',
  'changeme1234',
  'iloveyou1234',
  'p@ssw0rd1234',
  'correcthorsebatterystaple',
  'toolcare1234',
  'toolcare2026',
  'aaaaaaaaaaaa',
  '000000000000',
]);

export type PasswordCheckResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: 'TOO_SHORT' | 'TOO_LONG' | 'COMMON_PASSWORD' | 'REPEATED_CHARACTER';
    };

export function checkPasswordPolicy(password: string): PasswordCheckResult {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, reason: 'TOO_SHORT' };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, reason: 'TOO_LONG' };
  }
  const normalized = password.toLowerCase().trim();
  if (COMMON_BREACHED_PASSWORDS.has(normalized)) {
    return { ok: false, reason: 'COMMON_PASSWORD' };
  }
  // Reject trivial single-character repetition like "bbbbbbbbbbbb".
  if (new Set(password).size === 1) {
    return { ok: false, reason: 'REPEATED_CHARACTER' };
  }
  return { ok: true };
}
