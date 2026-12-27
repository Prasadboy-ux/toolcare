import {
  checkPasswordPolicy,
  isMandatoryMfaRole,
  newUuidV7,
  type RoleName,
} from '@toolcare/domain';
import type { PrismaClient, SessionState } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { verifyUserCredentials } from './auth-credentials';
import { hashPassword, randomOpaqueToken, sha256Hex, verifyPassword } from './crypto';
import { getDb } from './db';
import { getEnv } from './env';
import { getLogger } from './logger';
import { renderEmailTemplate, sendEmail } from './mailer';
import {
  PASSWORD_RESET_ACCOUNT_LIMIT,
  PASSWORD_RESET_WINDOW_MINUTES,
  REAUTH_USER_ATTEMPT_LIMIT,
  REAUTH_WINDOW_MS,
  checkSlidingWindowLimit,
} from './rate-limit';
import { AppError } from './route-guard';
import { createSession, revokeAllUserSessions, revokeSession, rotateSession } from './session';

/**
 * Authentication workflows (AUTHENTICATION_AUTHORIZATION.md §1.2–§1.7, C-06, C-13, D-02, D-03).
 */

const RESET_TOKEN_MINUTES = 30;
const ACTIVATION_TOKEN_HOURS = 72;
const PASSWORD_HISTORY_DEPTH = 5;

async function trySendMail(params: Parameters<typeof sendEmail>[0]): Promise<void> {
  try {
    await sendEmail(params);
  } catch (error) {
    // Email failure must never disclose account existence or crash auth responses (NOTIFICATION §7).
    getLogger().warn(
      { errName: error instanceof Error ? error.name : 'unknown', subject: params.subject },
      'failed to send auth email to local SMTP',
    );
  }
}

export async function loginWithCredentials(
  input: {
    identifier: string;
    password: string;
    ipAddress: string | null;
    userAgent: string | null;
    requestId: string;
  },
  options: { db?: PrismaClient; now?: Date } = {},
): Promise<
  | {
      ok: true;
      sessionId: string;
      rawToken: string;
      maxAgeSeconds: number;
      state: SessionState;
      role: RoleName;
    }
  | { ok: false; code: 'INVALID_CREDENTIALS' | 'RATE_LIMITED' }
> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const result = await verifyUserCredentials(input, { db, now });

  if (!result.ok) {
    if (result.lockedEmail) {
      const env = getEnv();
      const tpl = renderEmailTemplate({
        companyName: env.COMPANY_NAME,
        heading: 'Account temporarily locked',
        bodyLines: [
          'Your ToolCare account was temporarily locked after repeated failed sign-in attempts.',
          'Wait before trying again, or contact your administrator if you need help.',
        ],
      });
      await trySendMail({
        to: result.lockedEmail,
        subject: 'ToolCare account locked',
        ...tpl,
      });
    }
    return {
      ok: false,
      code: result.reason === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'INVALID_CREDENTIALS',
    };
  }

  const role = result.user.roleName as RoleName;
  // Determine session state (C-13, D-03):
  // - If user has MFA enabled -> MFA_PENDING
  // - Else if mandatory-MFA role (SUPER_ADMIN / ADMIN) OR admin-enforced MFA -> MFA_ENROLL_REQUIRED
  // - Else -> ACTIVE
  let state: SessionState = 'ACTIVE';
  if (result.user.mfaEnabled) {
    state = 'MFA_PENDING';
  } else if (isMandatoryMfaRole(role) || result.user.mfaEnforcedByAdmin) {
    state = 'MFA_ENROLL_REQUIRED';
  }

  const created = await db.$transaction(async (tx) => {
    const sess = await createSession(tx, {
      userId: result.user.id,
      state,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      now,
      reauthenticatedAt: null,
    });
    await writeAuditLog(tx, {
      actorUserId: result.user.id,
      action: state === 'ACTIVE' ? 'LOGIN_SUCCESS' : 'LOGIN_MFA_REQUIRED',
      entityType: 'user',
      entityId: result.user.id,
      ipAddress: input.ipAddress,
      requestId: input.requestId,
      summary: { sessionState: state },
    });
    return sess;
  });

  return {
    ok: true,
    sessionId: created.sessionId,
    rawToken: created.rawToken,
    maxAgeSeconds: created.maxAgeSeconds,
    state,
    role,
  };
}

export async function logoutSession(
  params: { sessionId: string; userId: string; ipAddress: string | null; requestId: string },
  options: { db?: PrismaClient } = {},
): Promise<void> {
  const db = options.db ?? getDb();
  await db.$transaction(async (tx) => {
    await revokeSession(tx, params.sessionId);
    await writeAuditLog(tx, {
      actorUserId: params.userId,
      action: 'LOGOUT',
      entityType: 'user',
      entityId: params.userId,
      ipAddress: params.ipAddress,
      requestId: params.requestId,
    });
  });
}

export async function logoutAllSessions(
  params: { userId: string; ipAddress: string | null; requestId: string },
  options: { db?: PrismaClient } = {},
): Promise<number> {
  const db = options.db ?? getDb();
  return db.$transaction(async (tx) => {
    const count = await revokeAllUserSessions(tx, params.userId);
    await writeAuditLog(tx, {
      actorUserId: params.userId,
      action: 'LOGOUT_ALL',
      entityType: 'user',
      entityId: params.userId,
      ipAddress: params.ipAddress,
      requestId: params.requestId,
      summary: { revokedCount: count },
    });
    return count;
  });
}

/**
 * Password reset request (AC-AUTH-07). Always returns the same generic response and does NOT
 * disclose whether the account exists. Token is 256-bit random, stored as SHA-256 hash, 30 min TTL.
 */
export async function requestPasswordReset(
  input: { email: string; ipAddress: string | null; requestId: string },
  options: { db?: PrismaClient; now?: Date } = {},
): Promise<{ rawTokenForTests?: string }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const email = input.email.trim().toLowerCase();

  const user = await db.user.findUnique({ where: { email } });
  if (!user || user.deletedAt !== null || user.status !== 'ACTIVE') {
    await db.$transaction(async (tx) => {
      await writeAuditLog(tx, {
        actorUserId: null,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'auth',
        ipAddress: input.ipAddress,
        requestId: input.requestId,
        summary: { delivered: false },
      });
    });
    return {};
  }

  // Per-account limit: 3 per hour (API_SPECIFICATION.md §15).
  const since = new Date(now.getTime() - PASSWORD_RESET_WINDOW_MINUTES * 60_000);
  const recentCount = await db.passwordResetToken.count({
    where: { userId: user.id, createdAt: { gte: since } },
  });
  if (recentCount >= PASSWORD_RESET_ACCOUNT_LIMIT) {
    return {};
  }

  const rawToken = randomOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(now.getTime() + RESET_TOKEN_MINUTES * 60_000);

  await db.$transaction(async (tx) => {
    await tx.passwordResetToken.create({
      data: {
        id: newUuidV7(now.getTime()),
        userId: user.id,
        tokenHash,
        expiresAt,
        createdAt: now,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: user.id,
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'user',
      entityId: user.id,
      ipAddress: input.ipAddress,
      requestId: input.requestId,
      summary: { delivered: true },
    });
  });

  const env = getEnv();
  const resetUrl = `${env.APP_URL}/password-reset/${encodeURIComponent(rawToken)}`;
  const tpl = renderEmailTemplate({
    companyName: env.COMPANY_NAME,
    heading: 'Reset your ToolCare password',
    bodyLines: [
      'A password reset was requested for your ToolCare account.',
      `This link expires in ${RESET_TOKEN_MINUTES} minutes and can only be used once.`,
      'If you did not request this change, ignore this email.',
    ],
    actionLabel: 'Set new password',
    actionUrl: resetUrl,
  });
  await trySendMail({ to: user.email, subject: 'Reset your ToolCare password', ...tpl });

  return env.NODE_ENV === 'test' ? { rawTokenForTests: rawToken } : {};
}

async function assertNotReusedPassword(
  db: PrismaClient,
  userId: string,
  newPassword: string,
): Promise<void> {
  const recent = await db.passwordHistory.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: PASSWORD_HISTORY_DEPTH,
  });
  for (const entry of recent) {
    if (await verifyPassword(entry.passwordHash, newPassword)) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'password', issue: 'cannot_reuse_last_5_passwords' },
      ]);
    }
  }
}

export async function confirmPasswordReset(
  input: { token: string; newPassword: string; ipAddress: string | null; requestId: string },
  options: { db?: PrismaClient; now?: Date } = {},
): Promise<void> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const policy = checkPasswordPolicy(input.newPassword);
  if (!policy.ok) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'password', issue: policy.reason }]);
  }

  const tokenHash = sha256Hex(input.token);
  const record = await db.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  if (
    !record ||
    record.usedAt !== null ||
    record.expiresAt.getTime() <= now.getTime() ||
    record.user.deletedAt !== null ||
    record.user.status !== 'ACTIVE'
  ) {
    throw new AppError('INVALID_CREDENTIALS');
  }

  await assertNotReusedPassword(db, record.userId, input.newPassword);
  const newHash = await hashPassword(input.newPassword);

  await db.$transaction(async (tx) => {
    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) {
      throw new AppError('INVALID_CREDENTIALS');
    }
    await tx.user.update({
      where: { id: record.userId },
      data: {
        passwordHash: newHash,
        failedLoginCount: 0,
        lockCount: 0,
        lockedUntil: null,
      },
    });
    await tx.passwordHistory.create({
      data: {
        id: newUuidV7(now.getTime()),
        userId: record.userId,
        passwordHash: newHash,
        createdAt: now,
      },
    });
    // AC-AUTH-09: confirming a reset revokes all existing sessions.
    await revokeAllUserSessions(tx, record.userId, now);
    await writeAuditLog(tx, {
      actorUserId: record.userId,
      action: 'PASSWORD_CHANGED',
      entityType: 'user',
      entityId: record.userId,
      ipAddress: input.ipAddress,
      requestId: input.requestId,
      summary: { source: 'PASSWORD_RESET' },
    });
  });
}

export async function activateAccount(
  input: { token: string; password: string; ipAddress: string | null; requestId: string },
  options: { db?: PrismaClient; now?: Date } = {},
): Promise<void> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const policy = checkPasswordPolicy(input.password);
  if (!policy.ok) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'password', issue: policy.reason }]);
  }

  const tokenHash = sha256Hex(input.token);
  const record = await db.activationToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  if (
    !record ||
    record.usedAt !== null ||
    record.expiresAt.getTime() <= now.getTime() ||
    record.user.deletedAt !== null ||
    record.user.status !== 'PENDING'
  ) {
    throw new AppError('INVALID_CREDENTIALS');
  }

  const passwordHash = await hashPassword(input.password);
  await db.$transaction(async (tx) => {
    const claimed = await tx.activationToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) {
      throw new AppError('INVALID_CREDENTIALS');
    }
    await tx.user.update({
      where: { id: record.userId },
      data: { passwordHash, status: 'ACTIVE' },
    });
    await tx.passwordHistory.create({
      data: { id: newUuidV7(now.getTime()), userId: record.userId, passwordHash, createdAt: now },
    });
    await writeAuditLog(tx, {
      actorUserId: record.userId,
      action: 'USER_ACTIVATED',
      entityType: 'user',
      entityId: record.userId,
      ipAddress: input.ipAddress,
      requestId: input.requestId,
      summary: { source: 'ACTIVATION_TOKEN' },
    });
  });
}

export async function issueActivationToken(
  tx: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0],
  userId: string,
  now: Date = new Date(),
): Promise<string> {
  const rawToken = randomOpaqueToken(32);
  await tx.activationToken.create({
    data: {
      id: newUuidV7(now.getTime()),
      userId,
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(now.getTime() + ACTIVATION_TOKEN_HOURS * 3600_000),
      createdAt: now,
    },
  });
  return rawToken;
}

export async function sendActivationEmail(
  email: string,
  fullName: string,
  rawToken: string,
): Promise<void> {
  const env = getEnv();
  const activationUrl = `${env.APP_URL}/activate/${encodeURIComponent(rawToken)}`;
  const tpl = renderEmailTemplate({
    companyName: env.COMPANY_NAME,
    heading: 'Activate your ToolCare account',
    bodyLines: [
      `Hello ${fullName},`,
      'An administrator created a ToolCare account for you.',
      `Set your password using the link below. It expires in ${ACTIVATION_TOKEN_HOURS} hours and works once.`,
    ],
    actionLabel: 'Activate account',
    actionUrl: activationUrl,
  });
  await trySendMail({ to: email, subject: 'Activate your ToolCare account', ...tpl });
}

export async function reauthenticateSession(
  input: {
    sessionId: string;
    userId: string;
    password: string;
    ipAddress: string | null;
    requestId: string;
  },
  options: { db?: PrismaClient; now?: Date } = {},
): Promise<void> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  if (
    !checkSlidingWindowLimit(
      `reauth:${input.userId}`,
      REAUTH_USER_ATTEMPT_LIMIT,
      REAUTH_WINDOW_MS,
      now.getTime(),
    )
  ) {
    throw new AppError('RATE_LIMITED');
  }

  const user = await db.user.findUnique({ where: { id: input.userId } });
  if (!user || !user.passwordHash || user.status !== 'ACTIVE' || user.deletedAt !== null) {
    throw new AppError('INVALID_CREDENTIALS');
  }
  const ok = await verifyPassword(user.passwordHash, input.password);
  if (!ok) {
    await db.$transaction(async (tx) => {
      await writeAuditLog(tx, {
        actorUserId: input.userId,
        action: 'REAUTH_FAILED',
        entityType: 'user',
        entityId: input.userId,
        ipAddress: input.ipAddress,
        requestId: input.requestId,
      });
    });
    throw new AppError('INVALID_CREDENTIALS');
  }
  await db.$transaction(async (tx) => {
    await tx.session.update({
      where: { id: input.sessionId },
      data: { reauthenticatedAt: now, lastSeenAt: now },
    });
    await writeAuditLog(tx, {
      actorUserId: input.userId,
      action: 'REAUTH_SUCCESS',
      entityType: 'user',
      entityId: input.userId,
      ipAddress: input.ipAddress,
      requestId: input.requestId,
    });
  });
}

export async function changeOwnPassword(
  input: {
    userId: string;
    sessionId: string;
    currentPassword: string;
    newPassword: string;
    userAgent?: string | null;
    ipAddress: string | null;
    requestId: string;
  },
  options: { db?: PrismaClient; now?: Date } = {},
): Promise<{ sessionId: string; rawToken: string; maxAgeSeconds: number }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const policy = checkPasswordPolicy(input.newPassword);
  if (!policy.ok) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'newPassword', issue: policy.reason }]);
  }
  const user = await db.user.findUnique({ where: { id: input.userId } });
  if (!user || !user.passwordHash) throw new AppError('INVALID_CREDENTIALS');
  if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
    throw new AppError('INVALID_CREDENTIALS');
  }
  await assertNotReusedPassword(db, input.userId, input.newPassword);
  const passwordHash = await hashPassword(input.newPassword);
  return db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: input.userId },
      data: { passwordHash },
    });
    await tx.passwordHistory.create({
      data: { id: newUuidV7(now.getTime()), userId: input.userId, passwordHash, createdAt: now },
    });
    // Rotate current session and revoke all other active sessions on credential change.
    const rotated = await rotateSession(tx, input.sessionId, {
      userId: input.userId,
      state: 'ACTIVE',
      ipAddress: input.ipAddress,
      userAgent: input.userAgent ?? null,
      now,
      reauthenticatedAt: now,
    });
    const revokedOthers = await tx.session.updateMany({
      where: {
        userId: input.userId,
        id: { not: rotated.sessionId },
        revokedAt: null,
      },
      data: { revokedAt: now },
    });
    await writeAuditLog(tx, {
      actorUserId: input.userId,
      action: 'PASSWORD_CHANGED',
      entityType: 'user',
      entityId: input.userId,
      ipAddress: input.ipAddress,
      requestId: input.requestId,
      summary: { source: 'SELF_PROFILE', revokedOtherSessions: revokedOthers.count },
    });
    return {
      sessionId: rotated.sessionId,
      rawToken: rotated.rawToken,
      maxAgeSeconds: rotated.maxAgeSeconds,
    };
  });
}
