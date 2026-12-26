import { describe, expect, it } from 'vitest';
import {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  buildCsrfCookie,
  parseCookieHeader,
  verifyCsrfToken,
} from './csrf';

describe('CSRF double-submit protection', () => {
  const token = 'a'.repeat(48);

  it('parses cookies cleanly and builds strict cookies', () => {
    expect(parseCookieHeader(null, CSRF_COOKIE_NAME)).toBeNull();
    expect(parseCookieHeader(`foo=1; ${CSRF_COOKIE_NAME}=${token}; bar=2`, CSRF_COOKIE_NAME)).toBe(
      token,
    );
    expect(buildCsrfCookie(token, true)).toContain('SameSite=Strict; Secure');
    expect(buildCsrfCookie(token, false)).not.toContain('Secure');
  });

  it('validates matching header and cookie tokens only', () => {
    const okReq = new Request('http://127.0.0.1/test', {
      headers: { cookie: `${CSRF_COOKIE_NAME}=${token}`, [CSRF_HEADER_NAME]: token },
    });
    expect(verifyCsrfToken(okReq)).toBe(true);

    const badReq = new Request('http://127.0.0.1/test', {
      headers: { cookie: `${CSRF_COOKIE_NAME}=${token}`, [CSRF_HEADER_NAME]: 'b'.repeat(48) },
    });
    expect(verifyCsrfToken(badReq)).toBe(false);

    const shortReq = new Request('http://127.0.0.1/test', {
      headers: { cookie: `${CSRF_COOKIE_NAME}=short`, [CSRF_HEADER_NAME]: 'short' },
    });
    expect(verifyCsrfToken(shortReq)).toBe(false);
  });
});
