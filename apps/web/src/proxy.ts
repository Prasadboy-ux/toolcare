import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp } from '@/lib/csp';
import { buildCsrfCookie, csrfCookieName, generateCsrfTokenAsync } from '@/server/csrf';

/**
 * Runs before every matched request: assigns a request ID (never trusted from the client), a
 * per-request CSP nonce, and a signed double-submit CSRF token cookie when missing.
 * Authentication and RBAC are enforced server-side in route handlers and layouts.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const nonce = btoa(crypto.randomUUID());
  const requestId = crypto.randomUUID();
  const runtimeEnv = process.env;
  const nodeEnvKey = 'NODE_ENV';
  const appUrlKey = 'APP_URL';
  const sessionSecretKey = 'SESSION_SECRET';
  const runtimeNodeEnv = runtimeEnv[nodeEnvKey];
  const runtimeAppUrl = runtimeEnv[appUrlKey] ?? '';
  const isProduction = runtimeNodeEnv === 'production';
  const isHttpsProduction = isProduction && runtimeAppUrl.startsWith('https://');
  const isDevelopment = runtimeNodeEnv === 'development';
  const csp = buildCsp(nonce, {
    isDevelopment,
    upgradeInsecureRequests: isHttpsProduction,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('x-request-id', requestId);
  requestHeaders.set('content-security-policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('X-Request-Id', requestId);
  if (isHttpsProduction) {
    response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  }

  // The Secure __Host- CSRF cookie is only usable over HTTPS. Derive the cookie mode from the
  // effective HTTPS production context (not NODE_ENV alone) so local HTTP production builds used
  // by E2E receive a usable signed double-submit cookie; production HTTPS keeps the hardened
  // __Host-toolcare_csrf; Secure cookie.
  const secureCookieContext = isHttpsProduction;
  const activeCookieName = csrfCookieName(secureCookieContext);
  if (!request.cookies.get(activeCookieName)?.value) {
    const signingSecret = runtimeEnv[sessionSecretKey];
    if (isProduction && !signingSecret) {
      return new NextResponse('Server security configuration missing', {
        status: 500,
        headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId },
      });
    }
    const token = await generateCsrfTokenAsync(signingSecret);
    response.headers.append('Set-Cookie', buildCsrfCookie(token, secureCookieContext));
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
