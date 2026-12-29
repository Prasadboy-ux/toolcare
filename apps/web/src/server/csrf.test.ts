import { describe, expect, it } from 'vitest';
import {
  CSRF_COOKIE_NAME,
  CSRF_COOKIE_NAME_PROD,
  CSRF_HEADER_NAME,
  buildCsrfCookie,
  csrfCookieName,
  generateCsrfTokenAsync,
  parseCookieHeader,
  verifyCsrfToken,
  verifyCsrfTokenAsync,
} from './csrf';

describe('CSRF double-submit protection', () => {
  const token = 'a'.repeat(48);

  it('parses cookies cleanly and builds strict environment-scoped cookies', () => {
    expect(parseCookieHeader(null, CSRF_COOKIE_NAME)).toBeNull();
    expect(parseCookieHeader(`foo=1; ${CSRF_COOKIE_NAME}=${token}; bar=2`, CSRF_COOKIE_NAME)).toBe(
      token,
    );
    expect(csrfCookieName(true)).toBe(CSRF_COOKIE_NAME_PROD);
    expect(csrfCookieName(false)).toBe(CSRF_COOKIE_NAME);

    const prodCookie = buildCsrfCookie(token, true);
    expect(prodCookie).toContain(`${CSRF_COOKIE_NAME_PROD}=`);
    expect(prodCookie).toContain('SameSite=Strict; Secure');

    const devCookie = buildCsrfCookie(token, false);
    expect(devCookie).toContain(`${CSRF_COOKIE_NAME}=`);
    expect(devCookie).not.toContain('Secure');
  });

  it('validates matching header and cookie tokens only', () => {
    const okReq = new Request('http://127.0.0.1/test', {
      headers: { cookie: `${CSRF_COOKIE_NAME}=${token}`, [CSRF_HEADER_NAME]: token },
    });
    expect(verifyCsrfToken(okReq, { isProduction: false })).toBe(true);

    const badReq = new Request('http://127.0.0.1/test', {
      headers: { cookie: `${CSRF_COOKIE_NAME}=${token}`, [CSRF_HEADER_NAME]: 'b'.repeat(48) },
    });
    expect(verifyCsrfToken(badReq, { isProduction: false })).toBe(false);

    const shortReq = new Request('http://127.0.0.1/test', {
      headers: { cookie: `${CSRF_COOKIE_NAME}=short`, [CSRF_HEADER_NAME]: 'short' },
    });
    expect(verifyCsrfToken(shortReq, { isProduction: false })).toBe(false);
  });

  it('verifies HMAC-bound tokens and enforces __Host- prefix in production', async () => {
    const secret = 's'.repeat(48);
    const signedToken = await generateCsrfTokenAsync(secret);
    expect(signedToken).toContain('.');

    const prodOk = new Request('https://toolcare.example.com/api', {
      headers: {
        cookie: `${CSRF_COOKIE_NAME_PROD}=${signedToken}`,
        [CSRF_HEADER_NAME]: signedToken,
      },
    });
    expect(
      await verifyCsrfTokenAsync(prodOk, {
        isProduction: true,
        hmacSecret: secret,
        requireSigned: true,
      }),
    ).toBe(true);

    // Tampered HMAC signature is rejected even when header and cookie match.
    const tampered = `${signedToken.slice(0, -1)}${signedToken.endsWith('0') ? '1' : '0'}`;
    const tamperedReq = new Request('https://toolcare.example.com/api', {
      headers: {
        cookie: `${CSRF_COOKIE_NAME_PROD}=${tampered}`,
        [CSRF_HEADER_NAME]: tampered,
      },
    });
    expect(
      await verifyCsrfTokenAsync(tamperedReq, {
        isProduction: true,
        hmacSecret: secret,
        requireSigned: true,
      }),
    ).toBe(false);

    // Production mode ignores non-__Host- cookies to defeat subdomain tossing.
    const legacyCookieReq = new Request('https://toolcare.example.com/api', {
      headers: {
        cookie: `${CSRF_COOKIE_NAME}=${signedToken}`,
        [CSRF_HEADER_NAME]: signedToken,
      },
    });
    expect(
      await verifyCsrfTokenAsync(legacyCookieReq, {
        isProduction: true,
        hmacSecret: secret,
      }),
    ).toBe(false);
  });

  it('accepts CSRF tokens signed under previous HMAC secret during SESSION_SECRET rotation (F-024)', async () => {
    const previousSecret = 'previous-session-signing-secret-0123456789abcdef';
    const nextSecret = 'next-active-session-signing-secret-9876543210fedcba';
    const rotatedToken = await generateCsrfTokenAsync(previousSecret);

    const req = new Request('https://toolcare.example.com/api', {
      headers: {
        cookie: `${CSRF_COOKIE_NAME_PROD}=${rotatedToken}`,
        [CSRF_HEADER_NAME]: rotatedToken,
      },
    });

    expect(
      await verifyCsrfTokenAsync(req, {
        isProduction: true,
        hmacSecret: nextSecret,
      }),
    ).toBe(false);

    expect(
      await verifyCsrfTokenAsync(req, {
        isProduction: true,
        hmacSecret: nextSecret,
        previousHmacSecret: previousSecret,
      }),
    ).toBe(true);
  });
});
