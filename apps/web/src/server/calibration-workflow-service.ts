import {
  CALIBRATION_STAGES,
  computeNextDueDate,
  evaluateIlacG24Interval,
  isValidStageTransition,
  newUuidV7,
  nextCalibrationStage,
  type CalibrationStage,
  type CalibrationWorkflowMode,
} from '@toolcare/domain';
import type { PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { recomputeEquipmentStatus } from './calibration-service';
import { getDb } from './db';
import { dateOnlyToIso, isoToDateOnly } from './equipment-service';
import type { AuditActor } from './master-data-service';
import { AppError } from './route-guard';

/**
 * Phase 3 & ISO 7.1/7.3/7.4/7.7: Configurable 12-stage calibration request lifecycle,
 * bulk calibration scheduling, ILAC G24:2022 interval review analysis, and intermediate checks.
 */

interface StageHistoryEntry {
  stage: CalibrationStage;
  timestamp: string;
  actorUserId: string;
  notes?: string | null;
}

export async function listCalibrationRequests(db: PrismaClient = getDb()) {
  const rows = await db.calibrationRequest.findMany({
    include: {
      equipment: { select: { equipmentCode: true, name: true, currentStatus: true } },
      requestedBy: { select: { fullName: true } },
      assignedProvider: { select: { name: true, qualificationStatus: true } },
      approvedBy: { select: { fullName: true } },
      releasedBy: { select: { fullName: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 150,
  });

  return rows.map((r) => ({
    id: r.id,
    requestCode: r.requestCode,
    equipmentId: r.equipmentId,
    equipmentCode: r.equipment.equipmentCode,
    equipmentName: r.equipment.name,
    workflowMode: r.workflowMode as CalibrationWorkflowMode,
    currentStage: r.currentStage as CalibrationStage,
    nextSuggestedStage: nextCalibrationStage(
      r.currentStage as CalibrationStage,
      r.workflowMode as CalibrationWorkflowMode,
    ),
    requestedByName: r.requestedBy.fullName,
    assignedProviderId: r.assignedProviderId,
    assignedProviderName: r.assignedProvider?.name ?? null,
    requestedDueDate: dateOnlyToIso(r.requestedDueDate),
    acceptanceRequirements: r.acceptanceRequirements,
    samplingRequired: r.samplingRequired,
    samplingNotes: r.samplingNotes,
    intakeCondition: r.intakeCondition,
    storageLocationNote: r.storageLocationNote,
    dispatchTrackingRef: r.dispatchTrackingRef,
    technicalReviewNotes: r.technicalReviewNotes,
    approvedByName: r.approvedBy?.fullName ?? null,
    releasedByName: r.releasedBy?.fullName ?? null,
    releaseNotes: r.releaseNotes,
    stageHistory: Array.isArray(r.stageHistory) ? r.stageHistory : [],
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function createCalibrationRequest(
  actor: AuditActor,
  input: {
    equipmentId: string;
    workflowMode?: CalibrationWorkflowMode;
    assignedProviderId?: string | null;
    requestedDueDate?: string | null;
    acceptanceRequirements: string;
    samplingRequired?: boolean;
    samplingNotes?: string | null;
    intakeCondition?: string | null;
    storageLocationNote?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string; requestCode: string }> {
  const equipment = await db.equipment.findFirst({
    where: { id: input.equipmentId, deletedAt: null },
    select: { id: true, equipmentCode: true, calibrationWorkflowMode: true },
  });
  if (!equipment) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'equipmentId', issue: 'not_found' }]);
  }
  if (input.assignedProviderId) {
    const provider = await db.calibrationProvider.findFirst({
      where: { id: input.assignedProviderId, deletedAt: null },
      select: { id: true },
    });
    if (!provider) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'assignedProviderId', issue: 'not_found' },
      ]);
    }
  }

  const now = new Date();
  const id = newUuidV7(now.getTime());
  const requestCode = `CR-${now.getUTCFullYear()}-${id.slice(-6).toUpperCase()}`;
  const mode = input.workflowMode ?? (equipment.calibrationWorkflowMode as CalibrationWorkflowMode);
  const initialHistory: StageHistoryEntry[] = [
    {
      stage: 'REQUESTED',
      timestamp: now.toISOString(),
      actorUserId: actor.id,
      notes: 'Initial calibration service request logged.',
    },
  ];

  await db.$transaction(async (tx) => {
    await tx.calibrationRequest.create({
      data: {
        id,
        requestCode,
        equipmentId: equipment.id,
        workflowMode: mode,
        currentStage: 'REQUESTED',
        requestedByUserId: actor.id,
        assignedProviderId: input.assignedProviderId ?? null,
        requestedDueDate: input.requestedDueDate ? isoToDateOnly(input.requestedDueDate) : null,
        acceptanceRequirements: input.acceptanceRequirements.trim(),
        samplingRequired: input.samplingRequired ?? false,
        samplingNotes: input.samplingNotes?.trim() || null,
        intakeCondition: input.intakeCondition?.trim() || null,
        storageLocationNote: input.storageLocationNote?.trim() || null,
        stageHistory: initialHistory as unknown as object[],
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CALIBRATION_REQUEST_CREATED',
      entityType: 'calibration_request',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { requestCode, equipmentCode: equipment.equipmentCode, workflowMode: mode },
    });
  });

  return { id, requestCode };
}

export async function advanceCalibrationRequestStage(
  actor: AuditActor,
  id: string,
  input: {
    targetStage: CalibrationStage;
    notes?: string | null;
    dispatchTrackingRef?: string | null;
    intakeCondition?: string | null;
    storageLocationNote?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ currentStage: CalibrationStage }> {
  const existing = await db.calibrationRequest.findUnique({ where: { id } });
  if (!existing) throw new AppError('NOT_FOUND');

  const fromStage = existing.currentStage as CalibrationStage;
  const mode = existing.workflowMode as CalibrationWorkflowMode;
  if (!isValidStageTransition(fromStage, input.targetStage, mode)) {
    throw new AppError('CONFLICT', [
      {
        field: 'targetStage',
        issue: `invalid_transition_from_${fromStage}_to_${input.targetStage}`,
      },
    ]);
  }

  const now = new Date();
  const prevHistory = Array.isArray(existing.stageHistory)
    ? (existing.stageHistory as unknown as StageHistoryEntry[])
    : [];
  const nextHistory: StageHistoryEntry[] = [
    ...prevHistory,
    {
      stage: input.targetStage,
      timestamp: now.toISOString(),
      actorUserId: actor.id,
      notes: input.notes?.trim() || null,
    },
  ];

  await db.$transaction(async (tx) => {
    await tx.calibrationRequest.update({
      where: { id },
      data: {
        currentStage: input.targetStage,
        ...(input.dispatchTrackingRef !== undefined
          ? { dispatchTrackingRef: input.dispatchTrackingRef?.trim() || null }
          : {}),
        ...(input.intakeCondition !== undefined
          ? { intakeCondition: input.intakeCondition?.trim() || null }
          : {}),
        ...(input.storageLocationNote !== undefined
          ? { storageLocationNote: input.storageLocationNote?.trim() || null }
          : {}),
        ...(input.targetStage === 'TECHNICAL_REVIEWED'
          ? {
              technicalReviewerId: actor.id,
              technicalReviewNotes: input.notes?.trim() || existing.technicalReviewNotes,
            }
          : {}),
        ...(input.targetStage === 'APPROVED' ? { approvedByUserId: actor.id } : {}),
        ...(input.targetStage === 'RELEASED'
          ? {
              releasedByUserId: actor.id,
              releaseNotes: input.notes?.trim() || existing.releaseNotes,
            }
          : {}),
        stageHistory: nextHistory as unknown as object[],
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CALIBRATION_REQUEST_STAGE_ADVANCED',
      entityType: 'calibration_request',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { fromStage, toStage: input.targetStage },
    });
  });

  return { currentStage: input.targetStage };
}

export async function bulkScheduleCalibrations(
  actor: AuditActor,
  input: {
    equipmentIds: readonly string[];
    requestedDueDate: string;
    workflowMode: CalibrationWorkflowMode;
    assignedProviderId?: string | null;
    acceptanceRequirements: string;
  },
  db: PrismaClient = getDb(),
): Promise<{ createdCount: number; requestCodes: string[] }> {
  const uniqueIds = Array.from(new Set(input.equipmentIds));
  if (uniqueIds.length === 0) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'equipmentIds', issue: 'required' }]);
  }

  const equipments = await db.equipment.findMany({
    where: { id: { in: uniqueIds }, deletedAt: null },
    select: { id: true, equipmentCode: true },
  });
  if (equipments.length !== uniqueIds.length) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'equipmentIds', issue: 'some_not_found' }]);
  }

  const now = new Date();
  const requestCodes: string[] = [];

  await db.$transaction(async (tx) => {
    for (const eq of equipments) {
      const reqId = newUuidV7(now.getTime());
      const requestCode = `CR-${now.getUTCFullYear()}-${reqId.slice(-6).toUpperCase()}`;
      requestCodes.push(requestCode);
      await tx.calibrationRequest.create({
        data: {
          id: reqId,
          requestCode,
          equipmentId: eq.id,
          workflowMode: input.workflowMode,
          currentStage: 'REQUESTED',
          requestedByUserId: actor.id,
          assignedProviderId: input.assignedProviderId ?? null,
          requestedDueDate: isoToDateOnly(input.requestedDueDate),
          acceptanceRequirements: input.acceptanceRequirements.trim(),
          stageHistory: [
            {
              stage: 'REQUESTED',
              timestamp: now.toISOString(),
              actorUserId: actor.id,
              notes: 'Bulk calibration plan schedule',
            },
          ],
        },
      });
    }
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CALIBRATION_BULK_SCHEDULED',
      entityType: 'calibration_request',
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { count: equipments.length, requestedDueDate: input.requestedDueDate },
    });
  });

  return { createdCount: requestCodes.length, requestCodes };
}

export async function getIlacG24Recommendation(equipmentId: string, db: PrismaClient = getDb()) {
  const eq = await db.equipment.findFirst({
    where: { id: equipmentId, deletedAt: null },
    select: {
      id: true,
      equipmentCode: true,
      calibrationIntervalDays: true,
      intervalJustification: true,
      ilacG24ReviewDate: true,
    },
  });
  if (!eq) throw new AppError('NOT_FOUND');

  const records = await db.calibrationRecord.findMany({
    where: { equipmentId, supersededBy: { is: null } },
    orderBy: [{ performedOn: 'desc' }, { recordedAt: 'desc' }],
    take: 5,
    select: { result: true },
  });

  const recommendation = evaluateIlacG24Interval({
    currentIntervalDays: eq.calibrationIntervalDays ?? 365,
    recentResults: records.map((r) => r.result),
  });

  return {
    equipmentId: eq.id,
    equipmentCode: eq.equipmentCode,
    currentIntervalDays: eq.calibrationIntervalDays,
    intervalJustification: eq.intervalJustification,
    ilacG24ReviewDate: dateOnlyToIso(eq.ilacG24ReviewDate),
    historySampleSize: records.length,
    ...recommendation,
  };
}

export async function listIntermediateChecks(
  params: { equipmentId?: string } = {},
  db: PrismaClient = getDb(),
) {
  const rows = await db.intermediateCheck.findMany({
    where: params.equipmentId ? { equipmentId: params.equipmentId } : {},
    include: {
      equipment: { select: { equipmentCode: true, name: true } },
      referenceStandard: { select: { standardCode: true, name: true } },
      checkedBy: { select: { fullName: true } },
    },
    orderBy: [{ checkedOn: 'desc' }, { createdAt: 'desc' }],
    take: 100,
  });

  return rows.map((r) => ({
    id: r.id,
    equipmentId: r.equipmentId,
    equipmentCode: r.equipment.equipmentCode,
    equipmentName: r.equipment.name,
    referenceStandardId: r.referenceStandardId,
    referenceStandardCode: r.referenceStandard?.standardCode ?? null,
    checkedOn: dateOnlyToIso(r.checkedOn)!,
    checkedByName: r.checkedBy.fullName,
    checkMethod: r.checkMethod,
    measuredValue: Number(r.measuredValue),
    referenceValue: Number(r.referenceValue),
    unit: r.unit,
    driftValue: Number(r.driftValue),
    toleranceLimit: Number(r.toleranceLimit),
    passed: r.passed,
    controlNotes: r.controlNotes,
  }));
}

export async function createIntermediateCheck(
  actor: AuditActor,
  input: {
    equipmentId: string;
    referenceStandardId?: string | null;
    checkedOn: string;
    checkMethod: string;
    measuredValue: number;
    referenceValue: number;
    unit: string;
    toleranceLimit: number;
    controlNotes?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string; passed: boolean; driftValue: number }> {
  const eq = await db.equipment.findFirst({
    where: { id: input.equipmentId, deletedAt: null },
    select: { id: true, equipmentCode: true },
  });
  if (!eq) throw new AppError('VALIDATION_FAILED', [{ field: 'equipmentId', issue: 'not_found' }]);
  if (input.toleranceLimit <= 0) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'toleranceLimit', issue: 'must_be_positive' },
    ]);
  }

  const driftValue = Number((input.measuredValue - input.referenceValue).toFixed(6));
  const passed = Math.abs(driftValue) <= input.toleranceLimit;
  const id = newUuidV7();

  await db.$transaction(async (tx) => {
    await tx.intermediateCheck.create({
      data: {
        id,
        equipmentId: eq.id,
        referenceStandardId: input.referenceStandardId ?? null,
        checkedOn: isoToDateOnly(input.checkedOn),
        checkedByUserId: actor.id,
        checkMethod: input.checkMethod.trim(),
        measuredValue: input.measuredValue,
        referenceValue: input.referenceValue,
        unit: input.unit.trim(),
        driftValue,
        toleranceLimit: input.toleranceLimit,
        passed,
        controlNotes: input.controlNotes?.trim() || null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'INTERMEDIATE_CHECK_RECORDED',
      entityType: 'intermediate_check',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { equipmentCode: eq.equipmentCode, driftValue, passed },
    });
  });

  return { id, passed, driftValue };
}

export { CALIBRATION_STAGES };

export async function listMeasurementObservations(
  calibrationRecordId: string,
  db: PrismaClient = getDb(),
) {
  const cal = await db.calibrationRecord.findUnique({
    where: { id: calibrationRecordId },
    select: { id: true },
  });
  if (!cal) throw new AppError('NOT_FOUND');

  const rows = await db.measurementObservation.findMany({
    where: { calibrationRecordId },
    orderBy: [{ createdAt: 'asc' }, { pointLabel: 'asc' }],
  });

  return rows.map((r) => ({
    id: r.id,
    calibrationRecordId: r.calibrationRecordId,
    pointLabel: r.pointLabel,
    nominalValue: r.nominalValue,
    measuredValue: r.measuredValue,
    measurementError: Number((r.measuredValue - r.nominalValue).toFixed(8)),
    unit: r.unit,
    toleranceMin: r.toleranceMin,
    toleranceMax: r.toleranceMax,
    expandedUncertainty: r.expandedUncertainty,
    passed: r.passed,
    notes: r.notes,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function addMeasurementObservation(
  actor: AuditActor,
  calibrationRecordId: string,
  input: {
    pointLabel: string;
    nominalValue: number;
    measuredValue: number;
    unit: string;
    toleranceMin?: number | null;
    toleranceMax?: number | null;
    expandedUncertainty?: number | null;
    passed: boolean;
    notes?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string; measurementError: number }> {
  const cal = await db.calibrationRecord.findUnique({
    where: { id: calibrationRecordId },
    select: { id: true, equipmentId: true },
  });
  if (!cal) throw new AppError('NOT_FOUND');

  const measurementError = Number((input.measuredValue - input.nominalValue).toFixed(8));
  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.measurementObservation.create({
      data: {
        id,
        calibrationRecordId,
        pointLabel: input.pointLabel.trim(),
        nominalValue: input.nominalValue,
        measuredValue: input.measuredValue,
        unit: input.unit.trim(),
        toleranceMin: input.toleranceMin ?? null,
        toleranceMax: input.toleranceMax ?? null,
        expandedUncertainty: input.expandedUncertainty ?? null,
        passed: input.passed,
        notes: input.notes?.trim() || null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'MEASUREMENT_OBSERVATION_RECORDED',
      entityType: 'measurement_observation',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        calibrationRecordId,
        pointLabel: input.pointLabel.trim(),
        measurementError,
        passed: input.passed,
      },
    });
  });
  return { id, measurementError };
}

export async function saveIlacG24IntervalReview(
  actor: AuditActor,
  equipmentId: string,
  input: {
    proposedIntervalDays: number;
    technicalJustification: string;
    applyImmediately?: boolean;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string; applied: boolean; recommendation: string }> {
  const eq = await db.equipment.findFirst({
    where: { id: equipmentId, deletedAt: null },
    select: {
      id: true,
      equipmentCode: true,
      calibrationRequired: true,
      calibrationIntervalDays: true,
      lastCalibrationDate: true,
    },
  });
  if (!eq) throw new AppError('NOT_FOUND');

  const records = await db.calibrationRecord.findMany({
    where: { equipmentId, supersededBy: { is: null } },
    orderBy: [{ performedOn: 'desc' }, { recordedAt: 'desc' }],
    take: 5,
    select: { result: true },
  });
  const evalResult = evaluateIlacG24Interval({
    currentIntervalDays: eq.calibrationIntervalDays ?? 365,
    recentResults: records.map((r) => r.result),
  });

  const now = new Date();
  const id = newUuidV7(now.getTime());
  const apply = Boolean(input.applyImmediately);

  const stabilityTrend =
    evalResult.action === 'SHORTEN'
      ? 'ELEVATED_RISK'
      : evalResult.action === 'EXTEND_CANDIDATE'
        ? 'STABLE'
        : 'INSUFFICIENT_HISTORY';

  await db.$transaction(async (tx) => {
    await tx.intervalReview.create({
      data: {
        id,
        equipmentId,
        previousIntervalDays: eq.calibrationIntervalDays ?? 365,
        proposedIntervalDays: input.proposedIntervalDays,
        recommendation: evalResult.action,
        stabilityTrend,
        technicalJustification: input.technicalJustification.trim(),
        reviewedByUserId: actor.id,
        approvedByUserId: apply ? actor.id : null,
        approvedAt: apply ? now : null,
        applied: apply,
      },
    });
    if (apply) {
      const nextDueIso =
        eq.calibrationRequired && eq.lastCalibrationDate
          ? computeNextDueDate(dateOnlyToIso(eq.lastCalibrationDate)!, input.proposedIntervalDays)
          : null;
      await tx.equipment.update({
        where: { id: equipmentId },
        data: {
          calibrationIntervalDays: input.proposedIntervalDays,
          intervalJustification: input.technicalJustification.trim(),
          ilacG24ReviewDate: now,
          ...(nextDueIso ? { nextDueDate: isoToDateOnly(nextDueIso) } : {}),
        },
      });
      await recomputeEquipmentStatus(tx, equipmentId, {
        reason: 'ILAC_G24_INTERVAL_UPDATED',
        actorUserId: actor.id,
        now,
      });
    }
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'ILAC_G24_INTERVAL_REVIEWED',
      entityType: 'interval_review',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        equipmentCode: eq.equipmentCode,
        previousIntervalDays: eq.calibrationIntervalDays ?? 365,
        proposedIntervalDays: input.proposedIntervalDays,
        applied: apply,
      },
    });
  });

  return { id, applied: apply, recommendation: evalResult.action };
}
