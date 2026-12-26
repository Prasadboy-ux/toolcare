import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp } from '@/lib/csp';
import { CSRF_COOKIE_NAME, buildCsrfCookie } from '@/server/csrf';

/**
 * Runs before every matched request: assigns a request ID (never trusted from the client), a
 * per-request CSP nonce, and a double-submit CSRF token cookie when missing.
 * Authentication and RBAC are enforced server-side in route handlers and layouts.
 */
export function proxy(request: NextRequest): NextResponse {
  const nonce = btoa(crypto.randomUUID());
  const requestId = crypto.randomUUID();
  const isDevelopment = process.env.NODE_ENV !== 'production';
  const csp = buildCsp(nonce, { isDevelopment });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('x-request-id', requestId);
  requestHeaders.set('content-security-policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('X-Request-Id', requestId);

  if (!request.cookies.get(CSRF_COOKIE_NAME)?.value) {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    response.headers.append('Set-Cookie', buildCsrfCookie(token, !isDevelopment));
  }

  return response;
}

export const config = {
  matcher: [
    {
      // Skip static assets; everything else (pages and API routes) is covered.
      source: '/((?!_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
