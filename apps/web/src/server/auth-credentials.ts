import Credentials from 'next-auth/providers/credentials';
import { z } from 'zod';
import { computeLockoutAfterFailure, isAccountLocked } from '@toolcare/domain';
import type { PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { verifyDummyPassword, verifyPassword } from './crypto';
import { getDb } from './db';
import { isCredentialStuffingIp, isLoginRateLimited, recordLoginAttempt } from './rate-limit';

/**
 * Auth.js Credentials provider definition (C-06, D-02).
 *
 * Auth.js is used strictly for credential verification — its JWT session strategy is NOT used
 * and NO Auth.js session cookie is issued. All sessions are managed by `./session.ts`.
 */

const credentialsSchema = z.object({
  identifier: z.string().trim().min(1).max(255),
  password: z.string().min(1).max(256),
});

export interface VerifiedAccount {
  readonly id: string;
  readonly username: string;
  readonly email: string;
  readonly mfaEnabled: boolean;
  readonly mfaEnforcedByAdmin: boolean;
  readonly roleName: string;
  readonly newlyLocked: boolean;
}

export type CredentialVerificationResult =
  | { readonly ok: true; readonly user: VerifiedAccount }
  | {
      readonly ok: false;
      readonly reason: 'INVALID_CREDENTIALS' | 'RATE_LIMITED';
      readonly lockedEmail?: string;
    };

export async function verifyUserCredentials(
  input: {
    readonly identifier: string;
    readonly password: string;
    readonly ipAddress: string | null;
    readonly requestId: string;
  },
  options: { db?: PrismaClient; now?: Date } = {},
): Promise<CredentialVerificationResult> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const parsed = credentialsSchema.safeParse({
    identifier: input.identifier,
    password: input.password,
  });
  if (!parsed.success) {
    await verifyDummyPassword('invalid');
    return { ok: false, reason: 'INVALID_CREDENTIALS' };
  }

  const normalized = parsed.data.identifier.toLowerCase();

  // Protect against distributed/multi-account credential stuffing from one IP without causing DoS
  // lockouts on victim accounts.
  const stuffingDetected = await isCredentialStuffingIp(db, input.ipAddress, now);
  if (stuffingDetected) {
    await verifyDummyPassword(parsed.data.password);
    await recordLoginAttempt(db, normalized, input.ipAddress, false, now);
    await db.$transaction(async (tx) => {
      await writeAuditLog(tx, {
        actorUserId: null,
        action: 'CREDENTIAL_STUFFING_DETECTED',
        entityType: 'security',
        ipAddress: input.ipAddress,
        requestId: input.requestId,
        summary: { identifier: normalized, reason: 'DISTINCT_TARGET_THRESHOLD_EXCEEDED' },
      });
    });
    return { ok: false, reason: 'RATE_LIMITED' };
  }

  // Check IP & account sliding-window rate limit first.
  const rateLimited = await isLoginRateLimited(db, normalized, input.ipAddress, now);
  if (rateLimited) {
    await verifyDummyPassword(parsed.data.password);
    await recordLoginAttempt(db, normalized, input.ipAddress, false, now);
    await db.$transaction(async (tx) => {
      await writeAuditLog(tx, {
        actorUserId: null,
        action: 'LOGIN_FAILURE',
        entityType: 'auth',
        ipAddress: input.ipAddress,
        requestId: input.requestId,
        summary: { identifier: normalized, reason: 'RATE_LIMITED' },
      });
    });
    return { ok: false, reason: 'INVALID_CREDENTIALS' };
  }

  const user = await db.user.findFirst({
    where: {
      OR: [{ email: normalized }, { username: normalized }],
    },
    include: { role: true },
  });

  if (!user || !user.passwordHash || user.deletedAt !== null || user.status !== 'ACTIVE') {
    await verifyDummyPassword(parsed.data.password);
    await recordLoginAttempt(db, normalized, input.ipAddress, false, now);
    await db.$transaction(async (tx) => {
      await writeAuditLog(tx, {
        actorUserId: user?.id ?? null,
        action: 'LOGIN_FAILURE',
        entityType: 'user',
        entityId: user?.id ?? null,
        ipAddress: input.ipAddress,
        requestId: input.requestId,
        summary: { identifier: normalized, reason: 'UNKNOWN_OR_INACTIVE' },
      });
    });
    return { ok: false, reason: 'INVALID_CREDENTIALS' };
  }

  if (isAccountLocked(user.lockedUntil, now)) {
    await verifyDummyPassword(parsed.data.password);
    await recordLoginAttempt(db, normalized, input.ipAddress, false, now);
    await db.$transaction(async (tx) => {
      await writeAuditLog(tx, {
        actorUserId: user.id,
        action: 'LOGIN_FAILURE',
        entityType: 'user',
        entityId: user.id,
        ipAddress: input.ipAddress,
        requestId: input.requestId,
        summary: { reason: 'LOCKED' },
      });
    });
    return { ok: false, reason: 'INVALID_CREDENTIALS' };
  }

  const passwordValid = await verifyPassword(user.passwordHash, parsed.data.password);
  if (!passwordValid) {
    const outcome = computeLockoutAfterFailure(user.failedLoginCount, user.lockCount, now);
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: outcome.failedLoginCount,
          lockCount: outcome.lockCount,
          ...(outcome.lockedUntil ? { lockedUntil: outcome.lockedUntil } : {}),
        },
      });
      await tx.loginAttempt.create({
        data: {
          usernameOrEmail: normalized,
          ipAddress: input.ipAddress,
          succeeded: false,
          attemptedAt: now,
        },
      });
      await writeAuditLog(tx, {
        actorUserId: user.id,
        action: outcome.newlyLocked ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILURE',
        entityType: 'user',
        entityId: user.id,
        ipAddress: input.ipAddress,
        requestId: input.requestId,
        summary: outcome.newlyLocked
          ? {
              failedLoginCount: outcome.failedLoginCount,
              lockedUntil: outcome.lockedUntil?.toISOString() ?? null,
            }
          : { reason: 'BAD_PASSWORD' },
      });
    });
    return {
      ok: false,
      reason: 'INVALID_CREDENTIALS',
      ...(outcome.newlyLocked ? { lockedEmail: user.email } : {}),
    };
  }

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: 0,
        lockCount: 0,
        lockedUntil: null,
        lastLoginAt: now,
      },
    });
    await tx.loginAttempt.create({
      data: {
        usernameOrEmail: normalized,
        ipAddress: input.ipAddress,
        succeeded: true,
        attemptedAt: now,
      },
    });
  });

  return {
    ok: true,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      mfaEnabled: user.mfaEnabled,
      mfaEnforcedByAdmin: user.mfaEnforcedByAdmin,
      roleName: user.role.name,
      newlyLocked: false,
    },
  };
}

/**
 * Auth.js Credentials provider configured for credential verification only.
 * Not mounted as a JWT session handler (per owner decision C-06).
 */
export const toolcareCredentialsProvider = Credentials({
  id: 'toolcare-credentials',
  name: 'ToolCare Credentials',
  credentials: {
    identifier: { label: 'Email or username', type: 'text' },
    password: { label: 'Password', type: 'password' },
  },
  async authorize(credentials, request) {
    const result = await verifyUserCredentials({
      identifier: String(credentials?.identifier ?? ''),
      password: String(credentials?.password ?? ''),
      ipAddress: request?.headers?.get('x-forwarded-for') ?? null,
      requestId: request?.headers?.get('x-request-id') ?? crypto.randomUUID(),
    });
    if (!result.ok) return null;
    return {
      id: result.user.id,
      name: result.user.username,
      email: result.user.email,
    };
  },
});
