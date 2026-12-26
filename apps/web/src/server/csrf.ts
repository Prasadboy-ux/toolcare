import { constantTimeEqual } from './crypto';

/**
 * Double-submit CSRF protection (API_SPECIFICATION.md §1, SECURITY_REQUIREMENTS.md §3).
 * Cookie is readable by same-origin client code (not HttpOnly) and paired with X-CSRF-Token header.
 */
export const CSRF_COOKIE_NAME = 'toolcare_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

export function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex < 0) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eqIndex + 1).trim());
    }
  }
  return null;
}

export function verifyCsrfToken(request: Request): boolean {
  const cookieToken = parseCookieHeader(request.headers.get('cookie'), CSRF_COOKIE_NAME);
  const headerToken = request.headers.get(CSRF_HEADER_NAME);
  if (!cookieToken || !headerToken || cookieToken.length < 32) {
    return false;
  }
  return constantTimeEqual(cookieToken, headerToken);
}

export function buildCsrfCookie(token: string, isProduction: boolean): string {
  const parts = [`${CSRF_COOKIE_NAME}=${encodeURIComponent(token)}`, 'Path=/', 'SameSite=Strict'];
  if (isProduction) parts.push('Secure');
  return parts.join('; ');
}
