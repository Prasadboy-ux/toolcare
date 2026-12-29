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
import {
  assertEquipmentScope,
  equipmentScopeWhere,
  scopeFromActor,
  type ActorAccessScope,
} from './authorization';
import { writeAuditLog } from './audit';
import { assertApprovalPolicy } from './approval-policy-service';
import { recomputeEquipmentStatus } from './calibration-service';
import { getDb } from './db';
import { dateOnlyToIso, isoToDateOnly } from './equipment-service';
import type { AuditActor } from './master-data-service';
import { AppError } from './route-guard';
import { assertTraceabilityForApproval } from './traceability-service';

/**
 * Phase 3 & ISO 7.1/7.3/7.4/7.7: Configurable 12-stage calibration request lifecycle,
 * bulk calibration scheduling, ILAC G24:2022 interval review analysis, and intermediate checks.
 */

interface StageHistoryEntry {
  stage: CalibrationStage;
  timestamp: string;
  actorUserId: string;
  notes?: string | null;
  traceabilitySnapshot?: unknown;
}

async function resolveActiveCalibrationRecordId(
  db: PrismaClient,
  rootRecordId: string,
): Promise<{ id: string; result: string; isSuperseded: boolean }> {
  let currentId = rootRecordId;
  let currentResult = 'PASS';
  let hopped = false;
  for (let i = 0; i < 25; i++) {
    const rec = await db.calibrationRecord.findUnique({
      where: { id: currentId },
      select: { id: true, result: true, supersededBy: { select: { id: true } } },
    });
    if (!rec) break;
    currentResult = rec.result;
    if (!rec.supersededBy) {
      return { id: rec.id, result: currentResult, isSuperseded: hopped };
    }
    hopped = true;
    currentId = rec.supersededBy.id;
  }
  return { id: currentId, result: currentResult, isSuperseded: hopped };
}

export async function listCalibrationRequests(
  dbOrOptions: PrismaClient | { db?: PrismaClient; scope?: ActorAccessScope } = {},
  scopeParam?: ActorAccessScope,
) {
  const isPrismaClient = '$transaction' in dbOrOptions;
  const db = isPrismaClient ? dbOrOptions : (dbOrOptions.db ?? getDb());
  const scope = isPrismaClient ? scopeParam : dbOrOptions.scope;
  const eqScope = equipmentScopeWhere(scope);

  const rows = await db.calibrationRequest.findMany({
    where: eqScope ? { equipment: eqScope } : {},
    include: {
      equipment: { select: { equipmentCode: true, name: true, currentStatus: true } },
      requestedBy: { select: { fullName: true } },
      assignedProvider: { select: { name: true, qualificationStatus: true } },
      approvedBy: { select: { fullName: true } },
      releasedBy: { select: { fullName: true } },
      calibrationRecord: {
        select: {
          id: true,
          result: true,
          supersededBy: {
            select: {
              id: true,
              result: true,
              supersededBy: { select: { id: true, result: true } },
            },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 150,
  });

  return rows.map((r) => {
    const leaf =
      r.calibrationRecord?.supersededBy?.supersededBy ??
      r.calibrationRecord?.supersededBy ??
      r.calibrationRecord;
    return {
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
      calibrationRecordId: r.calibrationRecord?.id ?? null,
      effectiveCalibrationRecordId: leaf?.id ?? null,
      effectiveCalibrationResult: leaf?.result ?? null,
      isRecordSuperseded: Boolean(r.calibrationRecord?.supersededBy),
      stageHistory: Array.isArray(r.stageHistory) ? r.stageHistory : [],
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  });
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
    select: {
      id: true,
      equipmentCode: true,
      calibrationWorkflowMode: true,
      departmentId: true,
      ownerUserId: true,
      custodianUserId: true,
    },
  });
  if (!equipment) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'equipmentId', issue: 'not_found' }]);
  }
  assertEquipmentScope(scopeFromActor(actor), equipment);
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
  const existing = await db.calibrationRequest.findUnique({
    where: { id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
      calibrationRecord: { select: { id: true } },
    },
  });
  if (!existing) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), existing.equipment);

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

  // F-016: segregation of duties (ISO/IEC 17025 impartiality/integrity).
  if (input.targetStage === 'TECHNICAL_REVIEWED' && actor.id === existing.requestedByUserId) {
    throw new AppError('FORBIDDEN', [
      { field: 'technicalReviewer', issue: 'must_be_independent_of_requester' },
    ]);
  }
  if (input.targetStage === 'APPROVED') {
    if (actor.id === existing.requestedByUserId) {
      throw new AppError('FORBIDDEN', [
        { field: 'approval', issue: 'must_be_independent_of_requester' },
      ]);
    }
    if (existing.technicalReviewerId && actor.id === existing.technicalReviewerId) {
      throw new AppError('FORBIDDEN', [
        { field: 'approval', issue: 'must_be_independent_of_technical_reviewer' },
      ]);
    }
  }
  if (input.targetStage === 'RELEASED') {
    if (actor.id === existing.requestedByUserId) {
      throw new AppError('FORBIDDEN', [
        { field: 'release', issue: 'must_be_independent_of_requester' },
      ]);
    }
    if (existing.approvedByUserId && actor.id === existing.approvedByUserId) {
      throw new AppError('FORBIDDEN', [
        { field: 'release', issue: 'must_be_independent_of_approver' },
      ]);
    }
  }

  // Configurable laboratory policies (competency / MFA) for independent review, approval, release.
  if (input.targetStage === 'TECHNICAL_REVIEWED') {
    await assertApprovalPolicy(actor.id, 'TECHNICAL_REVIEW', db);
  } else if (input.targetStage === 'APPROVED') {
    await assertApprovalPolicy(actor.id, 'APPROVAL', db);
  } else if (input.targetStage === 'RELEASED') {
    await assertApprovalPolicy(actor.id, 'RELEASE', db);
  }

  // F-009 & F-020: metrological traceability validates the latest non-superseded record on approval/release.
  let traceabilitySnapshot: unknown = null;
  if (
    (input.targetStage === 'APPROVED' || input.targetStage === 'RELEASED') &&
    existing.calibrationRecord
  ) {
    const activeRecord = await resolveActiveCalibrationRecordId(db, existing.calibrationRecord.id);
    const gate = await assertTraceabilityForApproval(actor, activeRecord.id, input.notes, db);
    traceabilitySnapshot = gate.snapshot;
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
      ...(traceabilitySnapshot ? { traceabilitySnapshot } : {}),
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
      summary: {
        fromStage,
        toStage: input.targetStage,
        ...(traceabilitySnapshot ? { traceabilitySnapshot } : {}),
      },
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
    select: {
      id: true,
      equipmentCode: true,
      departmentId: true,
      ownerUserId: true,
      custodianUserId: true,
    },
  });
  if (equipments.length !== uniqueIds.length) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'equipmentIds', issue: 'some_not_found' }]);
  }
  const actorScope = scopeFromActor(actor);
  for (const eq of equipments) {
    assertEquipmentScope(actorScope, eq);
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

export async function getIlacG24Recommendation(
  equipmentId: string,
  db: PrismaClient = getDb(),
  scope?: ActorAccessScope,
) {
  const eq = await db.equipment.findFirst({
    where: { id: equipmentId, deletedAt: null },
    select: {
      id: true,
      equipmentCode: true,
      calibrationIntervalDays: true,
      intervalJustification: true,
      ilacG24ReviewDate: true,
      departmentId: true,
      ownerUserId: true,
      custodianUserId: true,
    },
  });
  if (!eq) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scope, eq);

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
  params: { equipmentId?: string; scope?: ActorAccessScope } = {},
  db: PrismaClient = getDb(),
) {
  const eqScope = equipmentScopeWhere(params.scope);
  const rows = await db.intermediateCheck.findMany({
    where: {
      ...(params.equipmentId ? { equipmentId: params.equipmentId } : {}),
      ...(eqScope ? { equipment: eqScope } : {}),
    },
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
    select: {
      id: true,
      equipmentCode: true,
      departmentId: true,
      ownerUserId: true,
      custodianUserId: true,
    },
  });
  if (!eq) throw new AppError('VALIDATION_FAILED', [{ field: 'equipmentId', issue: 'not_found' }]);
  assertEquipmentScope(scopeFromActor(actor), eq);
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
  scope?: ActorAccessScope,
) {
  const cal = await db.calibrationRecord.findUnique({
    where: { id: calibrationRecordId },
    select: {
      id: true,
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!cal) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scope, cal.equipment);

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
    select: {
      id: true,
      equipmentId: true,
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
      supersededBy: { select: { id: true } },
    },
  });
  if (!cal) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), cal.equipment);
  if (cal.supersededBy) {
    throw new AppError('CONFLICT', [{ field: 'calibrationRecord', issue: 'superseded' }]);
  }
  if (
    input.toleranceMin !== undefined &&
    input.toleranceMin !== null &&
    input.toleranceMax !== undefined &&
    input.toleranceMax !== null &&
    input.toleranceMin > input.toleranceMax
  ) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'toleranceMin', issue: 'must_be_less_than_or_equal_to_toleranceMax' },
    ]);
  }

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
      departmentId: true,
      ownerUserId: true,
      custodianUserId: true,
    },
  });
  if (!eq) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), eq);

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
