import { expect, test } from '@playwright/test';

// AC-AUTH-10: no public registration route, page or API. Registration paths must return 404.
// (This list grows in P2 when the real auth routes exist, so the guard keeps working.)
const REGISTRATION_CANDIDATES = [
  '/register',
  '/registration',
  '/signup',
  '/sign-up',
  '/sign_up',
  '/join',
  '/create-account',
  '/auth/register',
  '/auth/signup',
  '/account/register',
  '/users/new',
  '/api/register',
  '/api/signup',
  '/api/auth/register',
  '/api/auth/signup',
  '/api/v1/register',
  '/api/v1/signup',
  '/api/v1/auth/register',
  '/api/v1/auth/signup',
  '/api/v1/users/register',
  '/api/v1/users/create',
  '/api/v1/users',
];

test.describe('no public registration (AC-AUTH-10)', () => {
  for (const path of REGISTRATION_CANDIDATES) {
    test(`GET and POST ${path} return 404`, async ({ request }) => {
      const get = await request.get(path, { maxRedirects: 0 });
      expect(get.status(), `GET ${path}`).toBe(404);
      const post = await request.post(path, { data: { email: 'x@example.com' }, maxRedirects: 0 });
      expect(post.status(), `POST ${path}`).toBe(404);
    });
  }
});

test.describe('security headers (SEC-02)', () => {
  test('pages send CSP with a nonce, framing and sniffing protections', async ({ request }) => {
    const response = await request.get('/login');
    const headers = response.headers();
    const csp = headers['content-security-policy'] ?? '';
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("style-src-attr 'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['x-powered-by']).toBeUndefined();
  });

  test('every response carries a fresh server-assigned request ID', async ({ request }) => {
    const first = await request.get('/login', {
      headers: { 'x-request-id': 'attacker-controlled' },
    });
    const second = await request.get('/login');
    const firstId = first.headers()['x-request-id'] ?? '';
    const secondId = second.headers()['x-request-id'] ?? '';
    expect(firstId).toMatch(/^[0-9a-f-]{36}$/);
    expect(secondId).toMatch(/^[0-9a-f-]{36}$/);
    expect(firstId).not.toBe(secondId);
  });
});

test.describe('health endpoint (API_SPECIFICATION section 14)', () => {
  test('reports ok with a database and reveals nothing else', async ({ request }) => {
    const response = await request.get('/api/v1/health');
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(await response.json()).toEqual({ status: 'ok' });
  });
});
