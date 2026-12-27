import {
  isMandatoryMfaRole,
  isRoleName,
  newUuidV7,
  permissionsForRole,
  type Permission,
  type RoleName,
} from '@toolcare/domain';
import type { Prisma, PrismaClient, SessionState } from '@toolcare/db';
import { getDb } from './db';
import { parseCookieHeader } from './csrf';
import { randomOpaqueToken, sha256Hex } from './crypto';
import { getEnv } from './env';

/**
 * First-party database-backed session layer (C-06, D-02, AUTHENTICATION_AUTHORIZATION.md §1.4).
 *
 * - Opaque 256-bit random token stored in an HttpOnly, SameSite=Strict, Path=/ cookie
 *   (`__Host-toolcare_session` with Secure in production).
 * - Only the SHA-256 hex hash is stored in the `sessions` table.
 * - Idle (default 30 min) and absolute (default 12 h) timeouts are enforced on every request.
 * - Sessions rotate on login, MFA completion, and privilege change.
 */

export const SESSION_COOKIE_NAME_DEV = 'toolcare_session';
export const SESSION_COOKIE_NAME_PROD = '__Host-toolcare_session';

export function sessionCookieName(): string {
  return getEnv().NODE_ENV === 'production' ? SESSION_COOKIE_NAME_PROD : SESSION_COOKIE_NAME_DEV;
}

export function buildSessionCookie(rawToken: string, maxAgeSeconds: number): string {
  const isProd = getEnv().NODE_ENV === 'production';
  const parts = [
    `${sessionCookieName()}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isProd) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookie(): string {
  const isProd = getEnv().NODE_ENV === 'production';
  const parts = [`${sessionCookieName()}=`, 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=0'];
  if (isProd) parts.push('Secure');
  return parts.join('; ');
}

export interface AuthenticatedSession {
  readonly sessionId: string;
  readonly state: SessionState;
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  readonly expiresAt: Date;
  readonly reauthenticatedAt: Date | null;
  readonly user: {
    readonly id: string;
    readonly username: string;
    readonly email: string;
    readonly fullName: string;
    readonly role: RoleName;
    readonly departmentId: string | null;
    readonly departmentName: string | null;
    readonly mfaEnabled: boolean;
    readonly mfaEnforcedByAdmin: boolean;
    readonly mfaMandatory: boolean;
    readonly permissions: readonly Permission[];
  };
}

export type SessionTxClient = Pick<Prisma.TransactionClient, 'session'>;

export interface CreateSessionInput {
  readonly userId: string;
  readonly state: SessionState;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
  readonly now?: Date;
  readonly reauthenticatedAt?: Date | null;
}

export async function createSession(
  tx: SessionTxClient | PrismaClient,
  input: CreateSessionInput,
): Promise<{ sessionId: string; rawToken: string; expiresAt: Date; maxAgeSeconds: number }> {
  const env = getEnv();
  const now = input.now ?? new Date();
  const rawToken = randomOpaqueToken(32); // 256 bits
  const tokenHash = sha256Hex(rawToken);
  const maxAgeSeconds = env.SESSION_ABSOLUTE_HOURS * 3600;
  const expiresAt = new Date(now.getTime() + maxAgeSeconds * 1000);
  const sessionId = newUuidV7(now.getTime());

  await tx.session.create({
    data: {
      id: sessionId,
      tokenHash,
      userId: input.userId,
      state: input.state,
      createdAt: now,
      lastSeenAt: now,
      expiresAt,
      reauthenticatedAt: input.reauthenticatedAt ?? null,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent ? input.userAgent.slice(0, 512) : null,
    },
  });

  return { sessionId, rawToken, expiresAt, maxAgeSeconds };
}

/** Revokes the previous session and issues a new opaque token with fresh ID. */
export async function rotateSession(
  tx: SessionTxClient,
  currentSessionId: string,
  nextInput: CreateSessionInput,
): Promise<{ sessionId: string; rawToken: string; expiresAt: Date; maxAgeSeconds: number }> {
  const now = nextInput.now ?? new Date();
  await tx.session.update({
    where: { id: currentSessionId },
    data: { revokedAt: now },
  });
  return createSession(tx, { ...nextInput, now });
}

export async function revokeSession(
  tx: SessionTxClient | PrismaClient,
  sessionId: string,
  now: Date = new Date(),
): Promise<void> {
  await tx.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: now },
  });
}

export async function revokeAllUserSessions(
  tx: SessionTxClient | PrismaClient,
  userId: string,
  now: Date = new Date(),
): Promise<number> {
  const result = await tx.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: now },
  });
  return result.count;
}

export async function markSessionReauthenticated(
  db: PrismaClient,
  sessionId: string,
  now: Date = new Date(),
): Promise<void> {
  await db.session.update({
    where: { id: sessionId },
    data: { reauthenticatedAt: now, lastSeenAt: now },
  });
}

export function isRecentlyReauthenticated(
  session: Pick<AuthenticatedSession, 'reauthenticatedAt'>,
  now: Date = new Date(),
): boolean {
  if (!session.reauthenticatedAt) return false;
  const windowMs = getEnv().REAUTH_WINDOW_MINUTES * 60_000;
  return now.getTime() - session.reauthenticatedAt.getTime() <= windowMs;
}

export function readSessionTokenFromCookieHeader(cookieHeader: string | null): string | null {
  return parseCookieHeader(cookieHeader, sessionCookieName());
}

/**
 * Looks up a session token, verifies user status, revocation, idle and absolute timeouts, and
 * touches `lastSeenAt` when valid. Returns null whenever the session is missing, expired, or invalid.
 */
export async function resolveSessionByToken(
  rawToken: string | null,
  options: { db?: PrismaClient; now?: Date; touch?: boolean } = {},
): Promise<AuthenticatedSession | null> {
  if (!rawToken || rawToken.length < 32) return null;
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const env = getEnv();
  const tokenHash = sha256Hex(rawToken);

  const record = await db.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: { role: true, department: true },
      },
    },
  });
  if (!record || record.revokedAt !== null) return null;

  // Absolute timeout
  if (record.expiresAt.getTime() <= now.getTime()) {
    await db.session.updateMany({
      where: { id: record.id, revokedAt: null },
      data: { revokedAt: now },
    });
    return null;
  }

  // Idle timeout
  const idleLimitMs = env.SESSION_IDLE_MINUTES * 60_000;
  if (now.getTime() - record.lastSeenAt.getTime() >= idleLimitMs) {
    await db.session.updateMany({
      where: { id: record.id, revokedAt: null },
      data: { revokedAt: now },
    });
    return null;
  }

  // User must remain ACTIVE and not soft-deleted
  if (record.user.status !== 'ACTIVE' || record.user.deletedAt !== null) {
    return null;
  }
  if (!isRoleName(record.user.role.name)) {
    return null;
  }

  if (options.touch !== false) {
    // Throttle DB writes to at most once every 30s unless reauth check needs freshness.
    if (now.getTime() - record.lastSeenAt.getTime() >= 30_000) {
      await db.session.update({
        where: { id: record.id },
        data: { lastSeenAt: now },
      });
    }
  }

  const role = record.user.role.name;
  return {
    sessionId: record.id,
    state: record.state,
    createdAt: record.createdAt,
    lastSeenAt: record.lastSeenAt,
    expiresAt: record.expiresAt,
    reauthenticatedAt: record.reauthenticatedAt,
    user: {
      id: record.user.id,
      username: record.user.username,
      email: record.user.email,
      fullName: record.user.fullName,
      role,
      departmentId: record.user.departmentId,
      departmentName: record.user.department?.name ?? null,
      mfaEnabled: record.user.mfaEnabled,
      mfaEnforcedByAdmin: record.user.mfaEnforcedByAdmin,
      mfaMandatory: isMandatoryMfaRole(role) || record.user.mfaEnforcedByAdmin,
      permissions: permissionsForRole(role),
    },
  };
}

export async function getSessionFromRequest(
  request: Request,
  options: { db?: PrismaClient; now?: Date; touch?: boolean } = {},
): Promise<AuthenticatedSession | null> {
  return resolveSessionByToken(
    readSessionTokenFromCookieHeader(request.headers.get('cookie')),
    options,
  );
}
