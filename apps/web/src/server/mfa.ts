import { randomBytes } from 'node:crypto';
import * as OTPAuth from 'otpauth';
import * as QRCode from 'qrcode';
import { newUuidV7 } from '@toolcare/domain';
import type { PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { decryptSecret, encryptSecret, sha256Hex } from './crypto';
import {
  MFA_IP_ATTEMPT_LIMIT,
  MFA_USER_ATTEMPT_LIMIT,
  MFA_WINDOW_MS,
  checkSlidingWindowLimit,
} from './rate-limit';
import { AppError } from './route-guard';

/**
 * TOTP MFA & recovery codes (AUTHENTICATION_AUTHORIZATION.md §1.6, D-03, C-13).
 * - TOTP secret encrypted at rest with AES-256-GCM using MFA_ENCRYPTION_KEY.
 * - Enrollment writes to `mfa_pending_secret_encrypted` first so abandoning enrollment never
 *   clobbers an already-active TOTP configuration.
 * - 10 single-use recovery codes, shown once on enrollment/regeneration, stored as SHA-256 hashes.
 */

const TOTP_ISSUER = 'ToolCare';
const RECOVERY_CODE_COUNT = 10;

export function generateTotpSecretBase32(): string {
  return new OTPAuth.Secret({ size: 20 }).base32;
}

export function buildTotp(secretBase32: string, accountLabel: string): OTPAuth.TOTP {
  return new OTPAuth.TOTP({
    issuer: TOTP_ISSUER,
    label: accountLabel,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
}

export function verifyTotpCode(secretBase32: string, accountLabel: string, code: string): boolean {
  const cleaned = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleaned)) return false;
  const totp = buildTotp(secretBase32, accountLabel);
  const delta = totp.validate({ token: cleaned, window: 1 });
  return delta !== null;
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRecoveryCode(): string {
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += RECOVERY_ALPHABET[bytes[i]! % RECOVERY_ALPHABET.length];
  }
  return `${out.slice(0, 4)}-${out.slice(4, 8)}`;
}

export function normalizeRecoveryCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function enforceMfaAttemptLimit(userId: string, ipAddress: string | null): void {
  const userOk = checkSlidingWindowLimit(`mfa:u:${userId}`, MFA_USER_ATTEMPT_LIMIT, MFA_WINDOW_MS);
  const ipOk = ipAddress
    ? checkSlidingWindowLimit(`mfa:ip:${ipAddress}`, MFA_IP_ATTEMPT_LIMIT, MFA_WINDOW_MS)
    : true;
  if (!userOk || !ipOk) {
    throw new AppError('RATE_LIMITED');
  }
}

export async function startMfaEnrollment(
  db: PrismaClient,
  userId: string,
  userEmail: string,
  meta?: { ipAddress: string | null; requestId: string | null },
): Promise<{ otpauthUri: string; qrCodeDataUrl: string; manualKey: string }> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, mfaEnabled: true },
  });
  if (!user) throw new AppError('NOT_FOUND');
  if (user.mfaEnabled) {
    throw new AppError('CONFLICT', [{ field: 'mfa', issue: 'mfa_already_enabled' }]);
  }

  const secretBase32 = generateTotpSecretBase32();
  const encrypted = encryptSecret(secretBase32);
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { mfaPendingSecretEncrypted: encrypted },
    });
    await writeAuditLog(tx, {
      actorUserId: userId,
      action: 'MFA_ENROLL_STARTED',
      entityType: 'user',
      entityId: userId,
      ipAddress: meta?.ipAddress ?? null,
      requestId: meta?.requestId ?? null,
    });
  });
  const totp = buildTotp(secretBase32, userEmail);
  const otpauthUri = totp.toString();
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, { margin: 1, width: 220 });
  return { otpauthUri, qrCodeDataUrl, manualKey: secretBase32 };
}

export async function confirmMfaEnrollment(
  db: PrismaClient,
  params: {
    userId: string;
    userEmail: string;
    code: string;
    ipAddress: string | null;
    requestId: string;
  },
): Promise<{ ok: true; recoveryCodes: string[] } | { ok: false }> {
  enforceMfaAttemptLimit(params.userId, params.ipAddress);

  const user = await db.user.findUnique({ where: { id: params.userId } });
  if (!user) return { ok: false };
  if (user.mfaEnabled) {
    throw new AppError('CONFLICT', [{ field: 'mfa', issue: 'mfa_already_enabled' }]);
  }
  const pendingBytes = user.mfaPendingSecretEncrypted;
  if (!pendingBytes) return { ok: false };

  const secretBase32 = decryptSecret(pendingBytes);
  if (!verifyTotpCode(secretBase32, params.userEmail, params.code)) {
    await db.$transaction(async (tx) => {
      await writeAuditLog(tx, {
        actorUserId: params.userId,
        action: 'MFA_FAILED',
        entityType: 'user',
        entityId: params.userId,
        ipAddress: params.ipAddress,
        requestId: params.requestId,
        summary: { stage: 'ENROLL_CONFIRM' },
      });
    });
    return { ok: false };
  }

  const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () => generateRecoveryCode());
  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: params.userId },
      data: {
        mfaEnabled: true,
        mfaSecretEncrypted: pendingBytes,
        mfaPendingSecretEncrypted: null,
      },
    });
    await tx.mfaRecoveryCode.updateMany({
      where: { userId: params.userId, usedAt: null },
      data: { usedAt: now },
    });
    for (const code of recoveryCodes) {
      await tx.mfaRecoveryCode.create({
        data: {
          id: newUuidV7(now.getTime()),
          userId: params.userId,
          codeHash: sha256Hex(normalizeRecoveryCode(code)),
          createdAt: now,
        },
      });
    }
    await writeAuditLog(tx, {
      actorUserId: params.userId,
      action: 'MFA_ENABLED',
      entityType: 'user',
      entityId: params.userId,
      ipAddress: params.ipAddress,
      requestId: params.requestId,
      summary: { recoveryCodesIssued: RECOVERY_CODE_COUNT },
    });
  });

  return { ok: true, recoveryCodes };
}

export async function regenerateMfaRecoveryCodes(
  db: PrismaClient,
  params: { userId: string; ipAddress: string | null; requestId: string },
): Promise<string[]> {
  const user = await db.user.findUnique({ where: { id: params.userId } });
  if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) {
    throw new AppError('CONFLICT', [{ field: 'mfa', issue: 'mfa_not_enabled' }]);
  }

  const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () => generateRecoveryCode());
  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.mfaRecoveryCode.updateMany({
      where: { userId: params.userId, usedAt: null },
      data: { usedAt: now },
    });
    for (const code of recoveryCodes) {
      await tx.mfaRecoveryCode.create({
        data: {
          id: newUuidV7(now.getTime()),
          userId: params.userId,
          codeHash: sha256Hex(normalizeRecoveryCode(code)),
          createdAt: now,
        },
      });
    }
    await writeAuditLog(tx, {
      actorUserId: params.userId,
      action: 'MFA_RECOVERY_CODES_REGENERATED',
      entityType: 'user',
      entityId: params.userId,
      ipAddress: params.ipAddress,
      requestId: params.requestId,
      summary: { recoveryCodesIssued: RECOVERY_CODE_COUNT },
    });
  });
  return recoveryCodes;
}

export async function verifyUserMfaChallenge(
  db: PrismaClient,
  params: {
    userId: string;
    userEmail: string;
    code: string;
    ipAddress: string | null;
    requestId: string;
  },
): Promise<{ ok: true; method: 'TOTP' | 'RECOVERY_CODE' } | { ok: false }> {
  enforceMfaAttemptLimit(params.userId, params.ipAddress);

  const user = await db.user.findUnique({ where: { id: params.userId } });
  if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) return { ok: false };

  const secretBase32 = decryptSecret(user.mfaSecretEncrypted);
  if (verifyTotpCode(secretBase32, params.userEmail, params.code)) {
    return { ok: true, method: 'TOTP' };
  }

  // Fallback: atomic single-use recovery code consume + audit log
  const codeHash = sha256Hex(normalizeRecoveryCode(params.code));
  const now = new Date();
  const matched = await db.mfaRecoveryCode.findFirst({
    where: { userId: params.userId, codeHash, usedAt: null },
  });
  if (matched) {
    const consumed = await db.$transaction(async (tx) => {
      const updated = await tx.mfaRecoveryCode.updateMany({
        where: { id: matched.id, usedAt: null },
        data: { usedAt: now },
      });
      if (updated.count === 1) {
        await writeAuditLog(tx, {
          actorUserId: params.userId,
          action: 'MFA_RECOVERY_CODE_USED',
          entityType: 'user',
          entityId: params.userId,
          ipAddress: params.ipAddress,
          requestId: params.requestId,
        });
        return true;
      }
      return false;
    });
    if (consumed) {
      return { ok: true, method: 'RECOVERY_CODE' };
    }
  }

  await db.$transaction(async (tx) => {
    await writeAuditLog(tx, {
      actorUserId: params.userId,
      action: 'MFA_FAILED',
      entityType: 'user',
      entityId: params.userId,
      ipAddress: params.ipAddress,
      requestId: params.requestId,
      summary: { stage: 'LOGIN_VERIFY' },
    });
  });
  return { ok: false };
}
