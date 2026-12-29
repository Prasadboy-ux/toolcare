import { constantTimeEqual } from './crypto';

/**
 * Double-submit CSRF protection (API_SPECIFICATION.md §1, SECURITY_REQUIREMENTS.md §3).
 *
 * Uses `__Host-toolcare_csrf` (with `Secure` and `SameSite=Strict`) in production HTTPS
 * deployments and `toolcare_csrf` locally/in HTTP test runs. Tokens issued by `proxy.ts` or
 * `signCsrfToken()` are HMAC-SHA256 bound to SESSION_SECRET (`<nonce>.<hmac>`) so an
 * attacker capable of subdomain cookie tossing cannot forge valid tokens cleanly.
 */
export const CSRF_COOKIE_NAME = 'toolcare_csrf';
export const CSRF_COOKIE_NAME_PROD = '__Host-toolcare_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

export function csrfCookieName(
  isProduction: boolean = process.env.NODE_ENV === 'production',
): string {
  return isProduction ? CSRF_COOKIE_NAME_PROD : CSRF_COOKIE_NAME;
}

export function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex < 0) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eqIndex + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function computeHmacHexAsync(nonce: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(`csrf:${nonce}`));
  return bytesToHex(new Uint8Array(sig));
}

/** Edge & Node compatible cryptographically bound CSRF token generator (`<nonce>.<hmac>`). */
export async function generateCsrfTokenAsync(secret?: string): Promise<string> {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const nonce = bytesToHex(bytes);
  if (!secret) return nonce;
  const sig = await computeHmacHexAsync(nonce, secret);
  return `${nonce}.${sig}`;
}

export interface VerifyCsrfOptions {
  readonly isProduction?: boolean;
  readonly hmacSecret?: string;
  readonly previousHmacSecret?: string;
  readonly requireSigned?: boolean;
}

export async function verifyCsrfTokenAsync(
  request: Request,
  options: VerifyCsrfOptions = {},
): Promise<boolean> {
  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  const cookieHeader = request.headers.get('cookie');
  const cookieToken = parseCookieHeader(cookieHeader, csrfCookieName(isProd));
  const headerToken = request.headers.get(CSRF_HEADER_NAME);
  if (!cookieToken || !headerToken || cookieToken.length < 32) {
    return false;
  }
  if (!constantTimeEqual(cookieToken, headerToken)) {
    return false;
  }

  const secret = options.hmacSecret;
  if (!secret) {
    return true;
  }
  const dotIdx = cookieToken.indexOf('.');
  if (dotIdx <= 0) {
    return !options.requireSigned;
  }
  const nonce = cookieToken.slice(0, dotIdx);
  const providedSig = cookieToken.slice(dotIdx + 1);
  if (nonce.length < 32 || !/^[a-f0-9]{64}$/i.test(providedSig)) {
    return false;
  }
  const expectedSig = await computeHmacHexAsync(nonce, secret);
  if (constantTimeEqual(providedSig.toLowerCase(), expectedSig)) {
    return true;
  }
  if (options.previousHmacSecret) {
    const previousSig = await computeHmacHexAsync(nonce, options.previousHmacSecret);
    return constantTimeEqual(providedSig.toLowerCase(), previousSig);
  }
  return false;
}

/** Synchronous double-submit comparator kept for lightweight unit tests and non-HMAC callers. */
export function verifyCsrfToken(
  request: Request,
  options: { isProduction?: boolean } = {},
): boolean {
  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  const cookieToken = parseCookieHeader(request.headers.get('cookie'), csrfCookieName(isProd));
  const headerToken = request.headers.get(CSRF_HEADER_NAME);
  if (!cookieToken || !headerToken || cookieToken.length < 32) {
    return false;
  }
  return constantTimeEqual(cookieToken, headerToken);
}

export function buildCsrfCookie(token: string, isProduction: boolean): string {
  const parts = [
    `${csrfCookieName(isProduction)}=${encodeURIComponent(token)}`,
    'Path=/',
    'SameSite=Strict',
  ];
  if (isProduction) parts.push('Secure');
  return parts.join('; ');
}
