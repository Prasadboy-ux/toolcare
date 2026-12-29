import {
  computeNextDueDate,
  deriveEquipmentStatus,
  newUuidV7,
  todayInTimeZone,
  type CalibrationResult,
  type EquipmentStatus,
  type InvestigationDecision,
} from '@toolcare/domain';
import type { Prisma, PrismaClient } from '@toolcare/db';
import {
  assertEquipmentScope,
  equipmentScopeWhere,
  scopeFromActor,
  type ActorAccessScope,
} from './authorization';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import { getEnv } from './env';
import { dateOnlyToIso, deriveReadTimeEquipmentStatus, isoToDateOnly } from './equipment-service';
import { AppError } from './route-guard';
import { queueNotificationIfAbsent } from './notifications-service';
import type { AuditActor } from './master-data-service';

/**
 * Calibration & investigation service (AC-CAL-01..07, C-01, C-07, D-12).
 *
 * Non-negotiable rules enforced here AND in Postgres:
 * - calibration_records is append-only (no update/delete method exists).
 * - Corrections insert a superseding record linked via supersedes_record_id.
 * - Both FAIL and CONDITIONAL_RESTRICTED_USE open an Investigation (C-01).
 * - Only FAIL sets OUT_OF_SERVICE. CONDITIONAL sets restricted_use=true (never plain AVAILABLE).
 * - Certificate links occur ONLY at calibration INSERT (C-07).
 * - Investigation release decisions require QA_MANAGER+ and step-up re-authentication.
 */

export interface CalibrationRecordDto {
  readonly id: string;
  readonly equipmentId: string;
  readonly equipmentCode: string;
  readonly equipmentName: string;
  readonly performedOn: string;
  readonly nextDueDate: string | null;
  readonly result: CalibrationResult;
  readonly restrictionDescription: string | null;
  readonly performedByType: 'INTERNAL' | 'EXTERNAL';
  readonly performedByName: string;
  readonly calibrationStandard: string | null;
  readonly asFoundNotes: string | null;
  readonly asLeftNotes: string | null;
  readonly certificateId: string | null;
  readonly certificateFilename: string | null;
  readonly certificateWithdrawn: boolean;
  readonly supersedesRecordId: string | null;
  readonly supersededByRecordId: string | null;
  readonly recordedByName: string;
  readonly recordedAt: string;
  readonly investigationId: string | null;
  readonly investigationStatus: 'OPEN' | 'CLOSED' | null;
  readonly calibrationRequestId: string | null;
  readonly calibrationProviderId: string | null;
  readonly certificateNumber: string | null;
  readonly temperatureC: number | null;
  readonly humidityPct: number | null;
  readonly uncertaintySummary: string | null;
  readonly decisionRule: string | null;
  readonly procedureDocId: string | null;
  readonly traceabilityStatus: string;
}

export interface InvestigationDto {
  readonly id: string;
  readonly equipmentId: string;
  readonly equipmentCode: string;
  readonly equipmentName: string;
  readonly calibrationRecordId: string;
  readonly triggerResult: CalibrationResult;
  readonly status: 'OPEN' | 'CLOSED';
  readonly rootCause: string | null;
  readonly impactAssessment: string | null;
  readonly correctiveAction: string | null;
  readonly decision: InvestigationDecision | null;
  readonly decisionNotes: string | null;
  readonly restrictionText: string | null;
  readonly decidedByName: string | null;
  readonly decidedAt: string | null;
  readonly openedByUserId: string;
  readonly calibrationRecordedByUserId: string;
  readonly openedByName: string;
  readonly openedAt: string;
  readonly updatedAt: string;
}

const CALIBRATION_INCLUDE = {
  equipment: {
    select: {
      equipmentCode: true,
      name: true,
      departmentId: true,
      ownerUserId: true,
      custodianUserId: true,
    },
  },
  certificate: { select: { originalFilename: true, deletedAt: true } },
  supersededBy: { select: { id: true } },
  recordedBy: { select: { fullName: true } },
  investigation: { select: { id: true, status: true } },
  traceabilityLinks: { select: { verificationStatus: true } },
} satisfies Prisma.CalibrationRecordInclude;

const INVESTIGATION_INCLUDE = {
  equipment: {
    select: {
      equipmentCode: true,
      name: true,
      departmentId: true,
      ownerUserId: true,
      custodianUserId: true,
    },
  },
  calibrationRecord: { select: { recordedByUserId: true } },
  openedBy: { select: { fullName: true } },
  decidedBy: { select: { fullName: true } },
} satisfies Prisma.InvestigationInclude;

function deriveEffectiveTraceabilityStatus(
  fallbackStatus: string,
  links: readonly { verificationStatus: string }[],
): string {
  if (links.length === 0) return fallbackStatus;
  if (links.some((l) => l.verificationStatus === 'INVALID')) return 'INVALID';
  if (links.some((l) => l.verificationStatus === 'MISSING')) return 'MISSING';
  if (links.some((l) => l.verificationStatus === 'WARNING')) return 'WARNING';
  if (links.some((l) => l.verificationStatus === 'PENDING')) return 'PENDING';
  return 'VERIFIED';
}

function toCalibrationDto(
  row: Prisma.CalibrationRecordGetPayload<{ include: typeof CALIBRATION_INCLUDE }>,
): CalibrationRecordDto {
  return {
    id: row.id,
    equipmentId: row.equipmentId,
    equipmentCode: row.equipment.equipmentCode,
    equipmentName: row.equipment.name,
    performedOn: dateOnlyToIso(row.performedOn)!,
    nextDueDate: dateOnlyToIso(row.nextDueDate),
    result: row.result as CalibrationResult,
    restrictionDescription: row.restrictionDescription,
    performedByType: row.performedByType,
    performedByName: row.performedByName,
    calibrationStandard: row.calibrationStandard,
    asFoundNotes: row.asFoundNotes,
    asLeftNotes: row.asLeftNotes,
    certificateId: row.certificateId,
    certificateFilename: row.certificate
      ? row.certificate.deletedAt
        ? 'Certificate withdrawn'
        : row.certificate.originalFilename
      : null,
    certificateWithdrawn: Boolean(row.certificate?.deletedAt),
    supersedesRecordId: row.supersedesRecordId,
    supersededByRecordId: row.supersededBy?.id ?? null,
    recordedByName: row.recordedBy.fullName,
    recordedAt: row.recordedAt.toISOString(),
    investigationId: row.investigation?.id ?? null,
    investigationStatus: row.investigation?.status ?? null,
    calibrationRequestId: row.calibrationRequestId ?? null,
    calibrationProviderId: row.calibrationProviderId ?? null,
    certificateNumber: row.certificateNumber ?? null,
    temperatureC: row.temperatureC !== null ? Number(row.temperatureC) : null,
    humidityPct: row.humidityPct !== null ? Number(row.humidityPct) : null,
    uncertaintySummary: row.uncertaintySummary ?? null,
    decisionRule: row.decisionRule ?? null,
    procedureDocId: row.procedureDocId ?? null,
    traceabilityStatus: deriveEffectiveTraceabilityStatus(
      row.traceabilityStatus,
      row.traceabilityLinks,
    ),
  };
}

function toInvestigationDto(
  row: Prisma.InvestigationGetPayload<{ include: typeof INVESTIGATION_INCLUDE }>,
): InvestigationDto {
  return {
    id: row.id,
    equipmentId: row.equipmentId,
    equipmentCode: row.equipment.equipmentCode,
    equipmentName: row.equipment.name,
    calibrationRecordId: row.calibrationRecordId,
    triggerResult: row.triggerResult as CalibrationResult,
    status: row.status,
    rootCause: row.rootCause,
    impactAssessment: row.impactAssessment,
    correctiveAction: row.correctiveAction,
    decision: (row.decision as InvestigationDecision | null) ?? null,
    decisionNotes: row.decisionNotes,
    restrictionText: row.restrictionText,
    decidedByName: row.decidedBy?.fullName ?? null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    openedByUserId: row.openedByUserId,
    calibrationRecordedByUserId: row.calibrationRecord.recordedByUserId,
    openedByName: row.openedBy.fullName,
    openedAt: row.openedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Recomputes and persists an equipment's derived status using the pure domain engine, recording
 * any change in append-only `equipment_status_history`. Safe to call inside any transaction.
 */
export async function recomputeEquipmentStatus(
  tx: Prisma.TransactionClient,
  equipmentId: string,
  options: {
    reason: string;
    actorUserId: string | null;
    hasOpenCorrectiveMaintenance?: boolean;
    now?: Date;
  },
): Promise<{ status: EquipmentStatus; restricted: boolean; restrictionText: string | null }> {
  const equipment = await tx.equipment.findUniqueOrThrow({ where: { id: equipmentId } });
  const settings = await tx.companySettings.findUnique({ where: { id: 1 } });
  const dueWindowDays = settings?.calibrationDueWindowDays ?? 14;
  const todayLocal = todayInTimeZone(options.now ?? new Date(), getEnv().APP_TIME_ZONE);

  // Latest active (non-superseded) calibration record.
  const latestCal = await tx.calibrationRecord.findFirst({
    where: {
      equipmentId,
      supersededBy: { is: null },
    },
    include: { investigation: true },
    orderBy: [{ performedOn: 'desc' }, { recordedAt: 'desc' }],
  });

  // Open FAIL-triggered investigations (ignoring superseded records).
  const openFailInvestigation = await tx.investigation.findFirst({
    where: {
      equipmentId,
      status: 'OPEN',
      triggerResult: 'FAIL',
      calibrationRecord: { supersededBy: { is: null } },
    },
    select: { id: true },
  });

  // Latest closed investigation decision across non-superseded records.
  const latestClosedInv = await tx.investigation.findFirst({
    where: {
      equipmentId,
      status: 'CLOSED',
      decision: { not: null },
      calibrationRecord: { supersededBy: { is: null } },
    },
    orderBy: [{ decidedAt: 'desc' }, { openedAt: 'desc' }],
  });

  const lastCalibrationDate = latestCal?.performedOn ?? null;
  const nextDueDate = latestCal?.nextDueDate ?? null;

  const openCorrectiveCount = await tx.maintenanceRecord.count({
    where: {
      equipmentId,
      maintenanceType: 'CORRECTIVE',
      completionStatus: 'OPEN',
    },
  });

  const derived = deriveEquipmentStatus({
    calibrationRequired: equipment.calibrationRequired,
    nextDueDate: dateOnlyToIso(nextDueDate),
    todayLocal,
    calibrationDueWindowDays: dueWindowDays,
    hasOpenFailInvestigation: Boolean(openFailInvestigation),
    hasOpenCorrectiveMaintenance: options.hasOpenCorrectiveMaintenance ?? openCorrectiveCount > 0,
    latestCalibrationResult: (latestCal?.result as CalibrationResult | undefined) ?? null,
    latestCalibrationRestrictionText: latestCal?.restrictionDescription ?? null,
    latestCalibrationHasDecision:
      latestCal?.investigation?.status === 'CLOSED' && latestCal.investigation.decision !== null,
    latestDecision: (latestClosedInv?.decision as InvestigationDecision | undefined) ?? null,
    latestDecisionRestrictionText: latestClosedInv?.restrictionText ?? null,
  });

  const statusChanged =
    equipment.currentStatus !== derived.status ||
    equipment.restrictedUse !== derived.restricted ||
    (equipment.restrictionText ?? null) !== (derived.restrictionText ?? null);

  await tx.equipment.update({
    where: { id: equipmentId },
    data: {
      lastCalibrationDate,
      nextDueDate,
      currentStatus: derived.status,
      restrictedUse: derived.restricted,
      restrictionText: derived.restrictionText,
    },
  });

  if (statusChanged) {
    await tx.equipmentStatusHistory.create({
      data: {
        id: newUuidV7(),
        equipmentId,
        previousStatus: equipment.currentStatus,
        newStatus: derived.status,
        restrictedUse: derived.restricted,
        restrictionText: derived.restrictionText,
        reason: options.reason.slice(0, 255),
        changedByUserId: options.actorUserId,
      },
    });
  }

  return derived;
}

export async function listCalibrationsForEquipment(
  equipmentId: string,
  db: PrismaClient = getDb(),
  scope?: ActorAccessScope,
): Promise<CalibrationRecordDto[]> {
  const exists = await db.equipment.findFirst({
    where: { id: equipmentId, deletedAt: null },
    select: { id: true, departmentId: true, ownerUserId: true, custodianUserId: true },
  });
  if (!exists) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scope, exists);

  const rows = await db.calibrationRecord.findMany({
    where: { equipmentId },
    include: CALIBRATION_INCLUDE,
    orderBy: [{ performedOn: 'desc' }, { recordedAt: 'desc' }],
  });
  return rows.map(toCalibrationDto);
}

export async function getCalibrationById(
  id: string,
  db: PrismaClient = getDb(),
  scope?: ActorAccessScope,
): Promise<CalibrationRecordDto> {
  const row = await db.calibrationRecord.findUnique({
    where: { id },
    include: CALIBRATION_INCLUDE,
  });
  if (!row) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scope, row.equipment);
  return toCalibrationDto(row);
}

export interface CreateCalibrationInput {
  performedOn: string;
  nextDueDate?: string | null;
  result: CalibrationResult;
  restrictionDescription?: string | null;
  performedByType: 'INTERNAL' | 'EXTERNAL';
  performedByName: string;
  calibrationStandard?: string | null;
  asFoundNotes?: string | null;
  asLeftNotes?: string | null;
  certificateId?: string | null;
  calibrationRequestId?: string | null;
  calibrationProviderId?: string | null;
  certificateNumber?: string | null;
  temperatureC?: number | null;
  humidityPct?: number | null;
  uncertaintySummary?: string | null;
  decisionRule?: string | null;
  procedureDocId?: string | null;
}

async function validateCalibrationInput(
  db: PrismaClient,
  equipment: {
    id: string;
    calibrationRequired: boolean;
    calibrationIntervalDays: number | null;
  },
  input: CreateCalibrationInput,
): Promise<{ nextDueDate: string | null; bindUnassignedCert: boolean }> {
  if (
    input.result === 'CONDITIONAL_RESTRICTED_USE' &&
    (!input.restrictionDescription || input.restrictionDescription.trim().length === 0)
  ) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'restrictionDescription', issue: 'required_for_conditional' },
    ]);
  }

  if (input.temperatureC !== undefined && input.temperatureC !== null) {
    if (
      !Number.isFinite(input.temperatureC) ||
      input.temperatureC < -100 ||
      input.temperatureC > 200
    ) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'temperatureC', issue: 'out_of_range' }]);
    }
  }
  if (input.humidityPct !== undefined && input.humidityPct !== null) {
    if (!Number.isFinite(input.humidityPct) || input.humidityPct < 0 || input.humidityPct > 100) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'humidityPct', issue: 'out_of_range' }]);
    }
  }
  if (input.calibrationRequestId) {
    const req = await db.calibrationRequest.findUnique({
      where: { id: input.calibrationRequestId },
      select: {
        id: true,
        equipmentId: true,
        currentStage: true,
        calibrationRecord: { select: { id: true } },
      },
    });
    if (!req) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'calibrationRequestId', issue: 'not_found' },
      ]);
    }
    if (req.equipmentId !== equipment.id) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'calibrationRequestId', issue: 'equipment_mismatch' },
      ]);
    }
    if (req.calibrationRecord) {
      throw new AppError('CONFLICT', [{ field: 'calibrationRequestId', issue: 'already_linked' }]);
    }
    if (['APPROVED', 'RELEASED', 'HISTORY_UPDATED', 'NEXT_SCHEDULED'].includes(req.currentStage)) {
      throw new AppError('CONFLICT', [
        { field: 'calibrationRequestId', issue: 'request_already_closed_or_approved' },
      ]);
    }
  }
  if (input.calibrationProviderId) {
    const provider = await db.calibrationProvider.findFirst({
      where: { id: input.calibrationProviderId, deletedAt: null },
      select: { id: true },
    });
    if (!provider) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'calibrationProviderId', issue: 'not_found' },
      ]);
    }
  }
  if (input.procedureDocId) {
    const doc = await db.controlledDocument.findFirst({
      where: { id: input.procedureDocId, isObsolete: false },
      select: { id: true },
    });
    if (!doc) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'procedureDocId', issue: 'not_found' }]);
    }
  }

  const settings = await db.companySettings.findUnique({ where: { id: 1 } });
  if (settings?.requireCertificateOnCalibration && !input.certificateId) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'certificateId', issue: 'certificate_required_by_settings' },
    ]);
  }

  let bindUnassignedCert = false;
  if (input.certificateId) {
    const cert = await db.certificate.findFirst({
      where: { id: input.certificateId, deletedAt: null },
      select: { id: true, equipmentId: true },
    });
    if (!cert) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'certificateId', issue: 'not_found' }]);
    }
    if (cert.equipmentId !== null && cert.equipmentId !== equipment.id) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'certificateId', issue: 'certificate_belongs_to_other_equipment' },
      ]);
    }
    bindUnassignedCert = cert.equipmentId === null;
  }

  let nextDue = input.nextDueDate ?? null;
  if (!nextDue && equipment.calibrationRequired && equipment.calibrationIntervalDays) {
    nextDue = computeNextDueDate(input.performedOn, equipment.calibrationIntervalDays);
  }
  if (nextDue && nextDue < input.performedOn) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'nextDueDate', issue: 'must_be_on_or_after_performed_on' },
    ]);
  }
  return { nextDueDate: nextDue, bindUnassignedCert };
}

async function notifyQaManagersOfInvestigation(
  tx: Prisma.TransactionClient,
  params: {
    investigationId: string;
    equipmentCode: string;
    equipmentName: string;
    triggerResult: string;
  },
): Promise<void> {
  const now = new Date();
  const todayLocal = todayInTimeZone(now, getEnv().APP_TIME_ZONE);
  const qaManagers = await tx.user.findMany({
    where: { status: 'ACTIVE', deletedAt: null, role: { name: 'QA_MANAGER' } },
    select: { id: true },
  });
  for (const qm of qaManagers) {
    await queueNotificationIfAbsent(tx, {
      recipientUserId: qm.id,
      eventType: 'INVESTIGATION_OPENED',
      entityType: 'investigation',
      entityId: params.investigationId,
      title: `Open investigation: ${params.equipmentCode}`,
      body: `${params.triggerResult} investigation awaiting review for ${params.equipmentName} (${params.equipmentCode}).`,
      channel: 'IN_APP',
      dedupeKey: `INVESTIGATION_OPENED:${params.investigationId}:${qm.id}:${todayLocal}`,
      now,
    });
  }
}

export async function recordCalibration(
  actor: AuditActor,
  equipmentId: string,
  input: CreateCalibrationInput,
  db: PrismaClient = getDb(),
): Promise<CalibrationRecordDto> {
  const equipment = await db.equipment.findFirst({
    where: { id: equipmentId, deletedAt: null },
  });
  if (!equipment) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), equipment);

  const { nextDueDate, bindUnassignedCert } = await validateCalibrationInput(db, equipment, input);

  const createdId = await db.$transaction(async (tx) => {
    const recordId = newUuidV7();
    if (bindUnassignedCert && input.certificateId) {
      await tx.certificate.update({
        where: { id: input.certificateId },
        data: { equipmentId },
      });
    }
    await tx.calibrationRecord.create({
      data: {
        id: recordId,
        equipmentId,
        performedOn: isoToDateOnly(input.performedOn),
        nextDueDate: nextDueDate ? isoToDateOnly(nextDueDate) : null,
        result: input.result,
        restrictionDescription:
          input.result === 'CONDITIONAL_RESTRICTED_USE'
            ? input.restrictionDescription!.trim()
            : null,
        performedByType: input.performedByType,
        performedByName: input.performedByName.trim(),
        calibrationStandard: input.calibrationStandard?.trim() || null,
        asFoundNotes: input.asFoundNotes?.trim() || null,
        asLeftNotes: input.asLeftNotes?.trim() || null,
        // C-07: certificate linked ONLY at INSERT.
        certificateId: input.certificateId ?? null,
        calibrationRequestId: input.calibrationRequestId ?? null,
        calibrationProviderId: input.calibrationProviderId ?? null,
        certificateNumber: input.certificateNumber?.trim() || null,
        temperatureC: input.temperatureC ?? null,
        humidityPct: input.humidityPct ?? null,
        uncertaintySummary: input.uncertaintySummary?.trim() || null,
        decisionRule: input.decisionRule?.trim() || null,
        procedureDocId: input.procedureDocId ?? null,
        recordedByUserId: actor.id,
      },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CALIBRATION_RECORDED',
      entityType: 'calibration_record',
      entityId: recordId,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        equipmentId,
        equipmentCode: equipment.equipmentCode,
        result: input.result,
        performedOn: input.performedOn,
        nextDueDate,
        certificateId: input.certificateId ?? null,
      },
    });

    // C-01: Both FAIL and CONDITIONAL_RESTRICTED_USE open an Investigation.
    if (input.result === 'FAIL' || input.result === 'CONDITIONAL_RESTRICTED_USE') {
      const invId = newUuidV7();
      await tx.investigation.create({
        data: {
          id: invId,
          equipmentId,
          calibrationRecordId: recordId,
          triggerResult: input.result,
          status: 'OPEN',
          openedByUserId: actor.id,
        },
      });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'INVESTIGATION_OPENED',
        entityType: 'investigation',
        entityId: invId,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
        summary: { equipmentId, calibrationRecordId: recordId, triggerResult: input.result },
      });
      await notifyQaManagersOfInvestigation(tx, {
        investigationId: invId,
        equipmentCode: equipment.equipmentCode,
        equipmentName: equipment.name,
        triggerResult: input.result,
      });
    }

    if (input.calibrationRequestId) {
      const linkedReq = await tx.calibrationRequest.findUnique({
        where: { id: input.calibrationRequestId },
        select: { id: true, currentStage: true, stageHistory: true },
      });
      if (linkedReq) {
        const now = new Date();
        if (linkedReq.currentStage === 'DISPATCHED_OR_IN_LAB') {
          const prevHistory = Array.isArray(linkedReq.stageHistory)
            ? (linkedReq.stageHistory as unknown as Record<string, unknown>[])
            : [];
          await tx.calibrationRequest.update({
            where: { id: linkedReq.id },
            data: {
              currentStage: 'CALIBRATION_PERFORMED',
              stageHistory: [
                ...prevHistory,
                {
                  stage: 'CALIBRATION_PERFORMED',
                  timestamp: now.toISOString(),
                  actorUserId: actor.id,
                  notes: 'Synchronized automatically from recorded calibration execution.',
                  calibrationRecordId: recordId,
                },
              ] as unknown as Prisma.InputJsonValue[],
            },
          });
          await writeAuditLog(tx, {
            actorUserId: actor.id,
            action: 'CALIBRATION_REQUEST_STAGE_ADVANCED',
            entityType: 'calibration_request',
            entityId: linkedReq.id,
            ipAddress: actor.ipAddress,
            requestId: actor.requestId,
            summary: {
              fromStage: linkedReq.currentStage,
              toStage: 'CALIBRATION_PERFORMED',
              synchronizedFromRecordId: recordId,
            },
          });
        } else {
          await tx.calibrationRequest.update({
            where: { id: linkedReq.id },
            data: { updatedAt: now },
          });
          await writeAuditLog(tx, {
            actorUserId: actor.id,
            action: 'CALIBRATION_REQUEST_RECORD_LINKED',
            entityType: 'calibration_request',
            entityId: linkedReq.id,
            ipAddress: actor.ipAddress,
            requestId: actor.requestId,
            summary: {
              calibrationRecordId: recordId,
              currentStage: linkedReq.currentStage,
            },
          });
        }
      }
    }

    await recomputeEquipmentStatus(tx, equipmentId, {
      reason: `CALIBRATION_${input.result}`,
      actorUserId: actor.id,
    });

    return recordId;
  });

  return getCalibrationById(createdId, db);
}

/**
 * Supersedes an existing calibration record by inserting a new row linked via supersedesRecordId.
 * The original record is never updated or deleted (AC-CAL-05).
 */
export async function supersedeCalibrationRecord(
  actor: AuditActor,
  originalRecordId: string,
  input: CreateCalibrationInput,
  db: PrismaClient = getDb(),
): Promise<CalibrationRecordDto> {
  const original = await db.calibrationRecord.findUnique({
    where: { id: originalRecordId },
    include: { equipment: true, supersededBy: true },
  });
  if (!original) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), original.equipment);
  if (original.supersededBy) {
    throw new AppError('CONFLICT', [{ field: 'calibration', issue: 'already_superseded' }]);
  }

  const { nextDueDate, bindUnassignedCert } = await validateCalibrationInput(
    db,
    original.equipment,
    input,
  );

  const createdId = await db.$transaction(async (tx) => {
    const newId = newUuidV7();
    if (bindUnassignedCert && input.certificateId) {
      await tx.certificate.update({
        where: { id: input.certificateId },
        data: { equipmentId: original.equipmentId },
      });
    }
    await tx.calibrationRecord.create({
      data: {
        id: newId,
        equipmentId: original.equipmentId,
        performedOn: isoToDateOnly(input.performedOn),
        nextDueDate: nextDueDate ? isoToDateOnly(nextDueDate) : null,
        result: input.result,
        restrictionDescription:
          input.result === 'CONDITIONAL_RESTRICTED_USE'
            ? input.restrictionDescription!.trim()
            : null,
        performedByType: input.performedByType,
        performedByName: input.performedByName.trim(),
        calibrationStandard: input.calibrationStandard?.trim() || null,
        asFoundNotes: input.asFoundNotes?.trim() || null,
        asLeftNotes: input.asLeftNotes?.trim() || null,
        certificateId: input.certificateId ?? null,
        supersedesRecordId: original.id,
        calibrationRequestId: input.calibrationRequestId ?? null,
        calibrationProviderId: input.calibrationProviderId ?? null,
        certificateNumber: input.certificateNumber?.trim() || null,
        temperatureC: input.temperatureC ?? null,
        humidityPct: input.humidityPct ?? null,
        uncertaintySummary: input.uncertaintySummary?.trim() || null,
        decisionRule: input.decisionRule?.trim() || null,
        procedureDocId: input.procedureDocId ?? null,
        recordedByUserId: actor.id,
      },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CALIBRATION_SUPERSEDED',
      entityType: 'calibration_record',
      entityId: newId,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        equipmentId: original.equipmentId,
        supersedesRecordId: original.id,
        oldResult: original.result,
        newResult: input.result,
      },
    });

    if (input.result === 'FAIL' || input.result === 'CONDITIONAL_RESTRICTED_USE') {
      const invId = newUuidV7();
      await tx.investigation.create({
        data: {
          id: invId,
          equipmentId: original.equipmentId,
          calibrationRecordId: newId,
          triggerResult: input.result,
          status: 'OPEN',
          openedByUserId: actor.id,
        },
      });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'INVESTIGATION_OPENED',
        entityType: 'investigation',
        entityId: invId,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
        summary: {
          equipmentId: original.equipmentId,
          calibrationRecordId: newId,
          triggerResult: input.result,
          fromSupersession: true,
        },
      });
      await notifyQaManagersOfInvestigation(tx, {
        investigationId: invId,
        equipmentCode: original.equipment.equipmentCode,
        equipmentName: original.equipment.name,
        triggerResult: input.result,
      });
    }

    if (original.calibrationRequestId) {
      await tx.calibrationRequest.update({
        where: { id: original.calibrationRequestId },
        data: { updatedAt: new Date() },
      });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'CALIBRATION_REQUEST_RECORD_SUPERSEDED',
        entityType: 'calibration_request',
        entityId: original.calibrationRequestId,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
        summary: {
          supersedesRecordId: original.id,
          newCalibrationRecordId: newId,
        },
      });
    }

    await recomputeEquipmentStatus(tx, original.equipmentId, {
      reason: `CALIBRATION_SUPERSEDED_${input.result}`,
      actorUserId: actor.id,
    });

    return newId;
  });

  return getCalibrationById(createdId, db);
}

export async function listDueCalibrations(
  dbOrOptions: PrismaClient | { db?: PrismaClient; days?: number; scope?: ActorAccessScope } = {},
  maybeOptions: { days?: number; scope?: ActorAccessScope } = {},
) {
  const isPrismaClient = '$transaction' in dbOrOptions;
  const db = isPrismaClient ? dbOrOptions : (dbOrOptions.db ?? getDb());
  const requestedDays = isPrismaClient ? maybeOptions.days : dbOrOptions.days;
  const scope = isPrismaClient ? maybeOptions.scope : dbOrOptions.scope;
  const eqScope = equipmentScopeWhere(scope);
  const settings = await db.companySettings.findUnique({ where: { id: 1 } });
  const dueWindowDays = requestedDays ?? settings?.calibrationDueWindowDays ?? 14;
  const todayLocal = todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE);
  const cutoffIso = computeNextDueDate(todayLocal, dueWindowDays);

  const rows = await db.equipment.findMany({
    where: {
      deletedAt: null,
      calibrationRequired: true,
      nextDueDate: { not: null, lte: isoToDateOnly(cutoffIso) },
      ...(eqScope ? eqScope : {}),
    },
    include: {
      department: { select: { name: true } },
      location: { select: { name: true } },
    },
    orderBy: { nextDueDate: 'asc' },
  });

  return {
    calibrationDueWindowDays: dueWindowDays,
    data: rows.map((row) => {
      const nextDue = dateOnlyToIso(row.nextDueDate)!;
      const derived = deriveReadTimeEquipmentStatus(
        {
          currentStatus: row.currentStatus as EquipmentStatus,
          calibrationRequired: row.calibrationRequired,
          nextDueDate: row.nextDueDate,
          restrictedUse: row.restrictedUse,
          restrictionText: row.restrictionText,
        },
        dueWindowDays,
        todayLocal,
      );
      return {
        id: row.id,
        equipmentCode: row.equipmentCode,
        name: row.name,
        departmentName: row.department.name,
        locationName: row.location.name,
        nextDueDate: nextDue,
        currentStatus: derived.status,
        restrictedUse: derived.restricted,
      };
    }),
  };
}

// --- Investigations ---

export async function listInvestigations(
  params: { status?: 'OPEN' | 'CLOSED'; scope?: ActorAccessScope } = {},
  db: PrismaClient = getDb(),
): Promise<InvestigationDto[]> {
  const eqScope = equipmentScopeWhere(params.scope);
  const rows = await db.investigation.findMany({
    where: {
      ...(params.status ? { status: params.status } : {}),
      ...(eqScope ? { equipment: eqScope } : {}),
    },
    include: INVESTIGATION_INCLUDE,
    orderBy: [{ status: 'asc' }, { openedAt: 'desc' }],
  });
  return rows.map(toInvestigationDto);
}

export async function getInvestigationById(
  id: string,
  db: PrismaClient = getDb(),
  scope?: ActorAccessScope,
): Promise<InvestigationDto> {
  const row = await db.investigation.findUnique({
    where: { id },
    include: INVESTIGATION_INCLUDE,
  });
  if (!row) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scope, row.equipment);
  return toInvestigationDto(row);
}

export async function updateInvestigationNotes(
  actor: AuditActor,
  id: string,
  input: { rootCause?: string; impactAssessment?: string; correctiveAction?: string },
  db: PrismaClient = getDb(),
): Promise<InvestigationDto> {
  const current = await db.investigation.findUnique({
    where: { id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!current) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), current.equipment);
  if (current.status === 'CLOSED') {
    throw new AppError('CONFLICT', [{ field: 'investigation', issue: 'already_closed' }]);
  }

  await db.$transaction(async (tx) => {
    await tx.investigation.update({
      where: { id },
      data: {
        ...(input.rootCause !== undefined ? { rootCause: input.rootCause.trim() || null } : {}),
        ...(input.impactAssessment !== undefined
          ? { impactAssessment: input.impactAssessment.trim() || null }
          : {}),
        ...(input.correctiveAction !== undefined
          ? { correctiveAction: input.correctiveAction.trim() || null }
          : {}),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'INVESTIGATION_UPDATED',
      entityType: 'investigation',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { equipmentId: current.equipmentId },
    });
  });

  return getInvestigationById(id, db);
}

export async function decideInvestigation(
  actor: AuditActor,
  id: string,
  input: {
    decision: InvestigationDecision;
    decisionNotes: string;
    restrictionText?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<InvestigationDto> {
  const current = await db.investigation.findUnique({
    where: { id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
      calibrationRecord: { select: { recordedByUserId: true } },
    },
  });
  if (!current) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), current.equipment);
  if (current.status === 'CLOSED') {
    throw new AppError('CONFLICT', [{ field: 'investigation', issue: 'already_closed' }]);
  }
  // F-018: Investigation release decisions must be independent of both opener and calibration recorder.
  if (
    current.openedByUserId === actor.id ||
    current.calibrationRecord.recordedByUserId === actor.id
  ) {
    throw new AppError('FORBIDDEN', [
      { field: 'decider', issue: 'must_be_independent_of_opener_and_recorder' },
    ]);
  }
  if (
    input.decision === 'RELEASE_RESTRICTED' &&
    (!input.restrictionText || input.restrictionText.trim().length === 0)
  ) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'restrictionText', issue: 'required_for_restricted_release' },
    ]);
  }

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.investigation.update({
      where: { id },
      data: {
        status: 'CLOSED',
        decision: input.decision,
        decisionNotes: input.decisionNotes.trim(),
        restrictionText:
          input.decision === 'RELEASE_RESTRICTED' ? input.restrictionText!.trim() : null,
        decidedByUserId: actor.id,
        decidedAt: now,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'INVESTIGATION_DECIDED',
      entityType: 'investigation',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        equipmentId: current.equipmentId,
        decision: input.decision,
      },
    });
    await recomputeEquipmentStatus(tx, current.equipmentId, {
      reason: `INVESTIGATION_${input.decision}`,
      actorUserId: actor.id,
      now,
    });
  });

  return getInvestigationById(id, db);
}
