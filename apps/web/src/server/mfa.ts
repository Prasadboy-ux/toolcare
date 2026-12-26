import { randomBytes } from 'node:crypto';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import { newUuidV7 } from '@toolcare/domain';
import type { PrismaClient } from '@toolcare/db';
import { decryptSecret, encryptSecret, sha256Hex } from './crypto';
import { writeAuditLog } from './audit';

/**
 * TOTP MFA & recovery codes (AUTHENTICATION_AUTHORIZATION.md §1.6, D-03, C-13).
 * - TOTP secret encrypted at rest with AES-256-GCM using MFA_ENCRYPTION_KEY.
 * - 10 single-use recovery codes, shown once on enrollment, stored as SHA-256 hashes.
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

export async function startMfaEnrollment(
  db: PrismaClient,
  userId: string,
  userEmail: string,
): Promise<{ otpauthUri: string; qrCodeDataUrl: string; manualKey: string }> {
  const secretBase32 = generateTotpSecretBase32();
  const encrypted = encryptSecret(secretBase32);
  await db.user.update({
    where: { id: userId },
    data: { mfaSecretEncrypted: encrypted },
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
  const user = await db.user.findUnique({ where: { id: params.userId } });
  if (!user || !user.mfaSecretEncrypted) return { ok: false };

  const secretBase32 = decryptSecret(user.mfaSecretEncrypted);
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
      data: { mfaEnabled: true },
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
  const user = await db.user.findUnique({ where: { id: params.userId } });
  if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) return { ok: false };

  const secretBase32 = decryptSecret(user.mfaSecretEncrypted);
  if (verifyTotpCode(secretBase32, params.userEmail, params.code)) {
    return { ok: true, method: 'TOTP' };
  }

  // Fallback: single-use recovery code
  const codeHash = sha256Hex(normalizeRecoveryCode(params.code));
  const now = new Date();
  const matched = await db.mfaRecoveryCode.findFirst({
    where: { userId: params.userId, codeHash, usedAt: null },
  });
  if (matched) {
    const consumed = await db.mfaRecoveryCode.updateMany({
      where: { id: matched.id, usedAt: null },
      data: { usedAt: now },
    });
    if (consumed.count === 1) {
      await db.$transaction(async (tx) => {
        await writeAuditLog(tx, {
          actorUserId: params.userId,
          action: 'MFA_RECOVERY_CODE_USED',
          entityType: 'user',
          entityId: params.userId,
          ipAddress: params.ipAddress,
          requestId: params.requestId,
        });
      });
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
