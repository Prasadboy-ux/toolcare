import type { PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import { getEnv } from './env';

export interface CompanySettingsDto {
  readonly companyName: string;
  readonly calibrationDueWindowDays: number;
  readonly reminderWindowDays: readonly number[];
  readonly requireCertificateOnCalibration: boolean;
  readonly requireCompetencyForApproval: boolean;
  readonly requireMfaForApproval: boolean;
  readonly retentionYears: number;
  readonly reminderSendHourLocal: number;
}

export async function getCompanySettings(
  options: { db?: PrismaClient } = {},
): Promise<CompanySettingsDto> {
  const db = options.db ?? getDb();
  const row = await db.companySettings.findUnique({ where: { id: 1 } });
  if (!row) {
    return {
      companyName: getEnv().COMPANY_NAME,
      calibrationDueWindowDays: 14,
      reminderWindowDays: [30, 14, 7],
      requireCertificateOnCalibration: false,
      requireCompetencyForApproval: false,
      requireMfaForApproval: false,
      retentionYears: 7,
      reminderSendHourLocal: 7,
    };
  }
  return {
    companyName: row.companyName,
    calibrationDueWindowDays: row.calibrationDueWindowDays,
    reminderWindowDays: [...row.reminderWindowDays].sort((a, b) => b - a),
    requireCertificateOnCalibration: row.requireCertificateOnCalibration,
    requireCompetencyForApproval: row.requireCompetencyForApproval,
    requireMfaForApproval: row.requireMfaForApproval,
    retentionYears: row.retentionYears,
    reminderSendHourLocal: row.reminderSendHourLocal,
  };
}

export async function updateCompanySettings(
  actor: { id: string; ipAddress: string | null; requestId: string },
  input: Partial<CompanySettingsDto>,
  options: { db?: PrismaClient } = {},
): Promise<CompanySettingsDto> {
  const db = options.db ?? getDb();
  const prev = await getCompanySettings({ db });
  const next: CompanySettingsDto = {
    companyName: input.companyName?.trim() ?? prev.companyName,
    calibrationDueWindowDays: input.calibrationDueWindowDays ?? prev.calibrationDueWindowDays,
    reminderWindowDays: input.reminderWindowDays
      ? [...new Set(input.reminderWindowDays)].sort((a, b) => b - a)
      : prev.reminderWindowDays,
    requireCertificateOnCalibration:
      input.requireCertificateOnCalibration ?? prev.requireCertificateOnCalibration,
    requireCompetencyForApproval:
      input.requireCompetencyForApproval ?? prev.requireCompetencyForApproval,
    requireMfaForApproval: input.requireMfaForApproval ?? prev.requireMfaForApproval,
    retentionYears: input.retentionYears ?? prev.retentionYears,
    reminderSendHourLocal: input.reminderSendHourLocal ?? prev.reminderSendHourLocal,
  };

  await db.$transaction(async (tx) => {
    await tx.companySettings.upsert({
      where: { id: 1 },
      update: {
        companyName: next.companyName,
        calibrationDueWindowDays: next.calibrationDueWindowDays,
        reminderWindowDays: [...next.reminderWindowDays],
        requireCertificateOnCalibration: next.requireCertificateOnCalibration,
        requireCompetencyForApproval: next.requireCompetencyForApproval,
        requireMfaForApproval: next.requireMfaForApproval,
        retentionYears: next.retentionYears,
        reminderSendHourLocal: next.reminderSendHourLocal,
      },
      create: {
        id: 1,
        companyName: next.companyName,
        calibrationDueWindowDays: next.calibrationDueWindowDays,
        reminderWindowDays: [...next.reminderWindowDays],
        requireCertificateOnCalibration: next.requireCertificateOnCalibration,
        requireCompetencyForApproval: next.requireCompetencyForApproval,
        requireMfaForApproval: next.requireMfaForApproval,
        retentionYears: next.retentionYears,
        reminderSendHourLocal: next.reminderSendHourLocal,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'SETTINGS_UPDATED',
      entityType: 'company_settings',
      entityId: '1',
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { old: prev, new: next },
    });
  });
  return next;
}
