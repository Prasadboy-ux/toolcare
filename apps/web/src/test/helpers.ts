import { newUuidV7, type RoleName } from '@toolcare/domain';
import { createPrismaClient, seedRbacAndSettings, type PrismaClient } from '@toolcare/db';
import { randomOpaqueToken, sha256Hex, hashPassword } from '@/server/crypto';
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from '@/server/csrf';
import { getDb } from '@/server/db';
import { createSession, sessionCookieName } from '@/server/session';
import { expect } from 'vitest';

export const TEST_PASSWORD = 'ToolCare-Test-Pass-2026!';

let seededOnce = false;
let cachedPasswordHash: Promise<string> | undefined;

export async function ensureTestRbacSeeded(): Promise<void> {
  if (seededOnce) return;
  const migrator = getMigratorDb();
  try {
    await seedRbacAndSettings(migrator, 'ToolCare Test Co');
    seededOnce = true;
  } finally {
    await migrator.$disconnect();
  }
}

export function getMigratorDb(): PrismaClient {
  const url = process.env.TEST_MIGRATION_DATABASE_URL;
  if (!url) throw new Error('TEST_MIGRATION_DATABASE_URL must be set.');
  return createPrismaClient(url);
}

export function uniqueSuffix(prefix: string): string {
  return `${prefix}-${newUuidV7().slice(-12)}`;
}

export async function getTestPasswordHash(): Promise<string> {
  cachedPasswordHash ??= hashPassword(TEST_PASSWORD);
  return cachedPasswordHash;
}

export interface TestActor {
  readonly id: string;
  readonly username: string;
  readonly email: string;
  readonly fullName: string;
  readonly role: RoleName;
  readonly sessionId: string;
  readonly rawSessionToken: string;
  readonly csrfToken: string;
  readonly cookieHeader: string;
}

export async function createTestUser(
  role: RoleName,
  options: {
    status?: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
    departmentId?: string | null;
    mfaEnabled?: boolean;
    password?: string;
    email?: string;
    username?: string;
    fullName?: string;
    db?: PrismaClient;
  } = {},
): Promise<{
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: RoleName;
  password: string;
}> {
  const db = options.db ?? getDb();
  await ensureTestRbacSeeded();

  const roleRow = await db.role.findUniqueOrThrow({ where: { name: role } });
  const suffix = uniqueSuffix(role.toLowerCase());
  const username = (options.username ?? suffix).toLowerCase();
  const email = (options.email ?? `${suffix}@example.com`).toLowerCase();
  const fullName = options.fullName ?? `Test ${role}`;
  const password = options.password ?? TEST_PASSWORD;
  const passwordHash =
    options.password !== undefined
      ? await hashPassword(options.password)
      : await getTestPasswordHash();

  const user = await db.user.create({
    data: {
      id: newUuidV7(),
      username,
      email,
      fullName,
      passwordHash,
      status: options.status ?? 'ACTIVE',
      roleId: roleRow.id,
      departmentId: options.departmentId ?? null,
      mfaEnabled: options.mfaEnabled ?? false,
    },
  });

  await db.passwordHistory.create({
    data: { id: newUuidV7(), userId: user.id, passwordHash },
  });

  return { id: user.id, username, email, fullName, role, password };
}

export async function createTestActor(
  role: RoleName,
  options: {
    departmentId?: string | null;
    state?: 'ACTIVE' | 'MFA_PENDING' | 'MFA_ENROLL_REQUIRED';
    reauthenticated?: boolean;
    mfaEnabled?: boolean;
    email?: string;
    username?: string;
    password?: string;
  } = {},
): Promise<TestActor> {
  const db = getDb();
  const user = await createTestUser(role, {
    departmentId: options.departmentId,
    mfaEnabled: options.mfaEnabled,
    email: options.email,
    username: options.username,
    password: options.password,
    db,
  });

  const now = new Date();
  const session = await createSession(db, {
    userId: user.id,
    state: options.state ?? 'ACTIVE',
    ipAddress: '127.0.0.1',
    userAgent: 'vitest-integration',
    now,
    reauthenticatedAt: options.reauthenticated ? now : null,
  });

  const csrfToken = randomOpaqueToken(24);
  const cookieHeader = `${sessionCookieName()}=${encodeURIComponent(session.rawToken)}; ${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}`;

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    role,
    sessionId: session.sessionId,
    rawSessionToken: session.rawToken,
    csrfToken,
    cookieHeader,
  };
}

export function buildRequest(
  path: string,
  options: {
    method?: string;
    actor?: TestActor;
    body?: unknown;
    headers?: Record<string, string>;
    includeCsrf?: boolean;
    cookie?: string;
  } = {},
): Request {
  const method = options.method ?? 'GET';
  const headers = new Headers(options.headers ?? {});
  if (!headers.has('x-forwarded-for')) headers.set('x-forwarded-for', '127.0.0.1');

  if (options.cookie) {
    headers.set('cookie', options.cookie);
  } else if (options.actor) {
    headers.set('cookie', options.actor.cookieHeader);
    if (options.includeCsrf !== false && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      headers.set(CSRF_HEADER_NAME, options.actor.csrfToken);
    }
  } else if (options.includeCsrf !== false && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const publicCsrf = randomOpaqueToken(24);
    headers.set('cookie', `${CSRF_COOKIE_NAME}=${encodeURIComponent(publicCsrf)}`);
    headers.set(CSRF_HEADER_NAME, publicCsrf);
  }

  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(options.body);
  }

  return new Request(`http://127.0.0.1:3100${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body } : {}),
  });
}

export async function callRoute<TParams extends Record<string, string> = Record<string, string>>(
  handler: (req: Request, ctx?: { params: Promise<TParams> }) => Promise<Response>,
  request: Request,
  params: TParams = {} as TParams,
): Promise<Response> {
  return handler(request, { params: Promise.resolve(params) });
}

export function extractCookieValue(setCookieHeader: string | null, name: string): string | null {
  if (!setCookieHeader) return null;
  const match = setCookieHeader.match(new RegExp(`(?:^|,\\s*)${name}=([^;]+)`));
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export function hashToken(raw: string): string {
  return sha256Hex(raw);
}

const FORBIDDEN_SECRET_KEYS = new Set([
  'passwordhash',
  'password_hash',
  'mfasecretencrypted',
  'mfa_secret_encrypted',
  'mfapendingsecretencrypted',
  'mfa_pending_secret_encrypted',
  'tokenhash',
  'token_hash',
  'codehash',
  'code_hash',
]);

export function assertNoSecretFields(payload: unknown, path = '$'): void {
  if (payload === null || payload === undefined) return;
  if (typeof payload === 'string') {
    expect(payload, `argon2 hash leaked at ${path}`).not.toContain('$argon2');
    return;
  }
  if (Array.isArray(payload)) {
    payload.forEach((item, index) => assertNoSecretFields(item, `${path}[${index}]`));
    return;
  }
  if (typeof payload === 'object') {
    for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
      expect(
        FORBIDDEN_SECRET_KEYS.has(key.toLowerCase()),
        `secret field ${key} leaked at ${path}`,
      ).toBe(false);
      assertNoSecretFields(value, `${path}.${key}`);
    }
  }
}
