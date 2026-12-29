import {
  evaluateTraceabilityChain,
  newUuidV7,
  type SupplierQualificationStatus,
  type TraceabilityLinkNodeInput,
  type TraceabilityVerificationStatus,
} from '@toolcare/domain';
import type { PrismaClient } from '@toolcare/db';
import {
  assertEquipmentScope,
  equipmentScopeWhere,
  scopeFromActor,
  type ActorAccessScope,
} from './authorization';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import { dateOnlyToIso, isoToDateOnly } from './equipment-service';
import type { AuditActor } from './master-data-service';
import { AppError } from './route-guard';

/**
 * ISO/IEC 17025:2017 Clauses 6.5 (Metrological Traceability) & 6.6 (External Providers).
 * Verifies supplier qualification, accreditation validity dates, scope fit, and reference standard
 * expiration rather than marking traceability verified based solely on file upload presence.
 */

export async function listSuppliers(db: PrismaClient = getDb()) {
  const rows = await db.calibrationProvider.findMany({
    where: { deletedAt: null },
    include: { scopes: { where: { isActive: true }, orderBy: { quantityMeasured: 'asc' } } },
    orderBy: { name: 'asc' },
  });

  return rows.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    contactEmail: p.contactEmail,
    phone: p.phone,
    address: p.address,
    accreditationBody: p.accreditationBody,
    accreditationNumber: p.accreditationNumber,
    accreditedUntil: dateOnlyToIso(p.accreditedUntil),
    qualificationStatus: p.qualificationStatus as SupplierQualificationStatus,
    performanceScore: p.performanceScore,
    lastEvaluatedOn: dateOnlyToIso(p.lastEvaluatedOn),
    nextEvaluationOn: dateOnlyToIso(p.nextEvaluationOn),
    notes: p.notes,
    scopes: p.scopes.map((s) => ({
      id: s.id,
      quantityMeasured: s.quantityMeasured,
      instrumentCategory: s.instrumentCategory,
      minRange: s.minRange !== null ? Number(s.minRange) : null,
      maxRange: s.maxRange !== null ? Number(s.maxRange) : null,
      unit: s.unit,
      cmcUncertainty: s.cmcUncertainty,
      verifiedOn: dateOnlyToIso(s.verifiedOn),
      isActive: s.isActive,
    })),
  }));
}

export async function createSupplier(
  actor: AuditActor,
  input: {
    code: string;
    name: string;
    contactEmail?: string | null;
    phone?: string | null;
    address?: string | null;
    accreditationBody?: string | null;
    accreditationNumber?: string | null;
    accreditedUntil?: string | null;
    notes?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string }> {
  const code = input.code.trim().toUpperCase();
  const existing = await db.calibrationProvider.findUnique({ where: { code } });
  if (existing) throw new AppError('CONFLICT', [{ field: 'code', issue: 'already_exists' }]);

  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.calibrationProvider.create({
      data: {
        id,
        code,
        name: input.name.trim(),
        contactEmail: input.contactEmail?.trim() || null,
        phone: input.phone?.trim() || null,
        address: input.address?.trim() || null,
        accreditationBody: input.accreditationBody?.trim() || null,
        accreditationNumber: input.accreditationNumber?.trim() || null,
        accreditedUntil: input.accreditedUntil ? isoToDateOnly(input.accreditedUntil) : null,
        qualificationStatus: 'PENDING',
        notes: input.notes?.trim() || null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'SUPPLIER_CREATED',
      entityType: 'calibration_provider',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { code, name: input.name.trim() },
    });
  });
  return { id };
}

export async function qualifySupplier(
  actor: AuditActor,
  id: string,
  input: {
    qualificationStatus: SupplierQualificationStatus;
    performanceScore?: number | null;
    nextEvaluationOn?: string | null;
    notes?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<void> {
  const existing = await db.calibrationProvider.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new AppError('NOT_FOUND');

  await db.$transaction(async (tx) => {
    await tx.calibrationProvider.update({
      where: { id },
      data: {
        qualificationStatus: input.qualificationStatus,
        ...(input.performanceScore !== undefined
          ? { performanceScore: input.performanceScore }
          : {}),
        lastEvaluatedOn: isoToDateOnly(new Date().toISOString().slice(0, 10)),
        ...(input.nextEvaluationOn !== undefined
          ? {
              nextEvaluationOn: input.nextEvaluationOn
                ? isoToDateOnly(input.nextEvaluationOn)
                : null,
            }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'SUPPLIER_QUALIFIED',
      entityType: 'calibration_provider',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        oldStatus: existing.qualificationStatus,
        newStatus: input.qualificationStatus,
      },
    });
  });
}

export async function addSupplierAccreditationScope(
  actor: AuditActor,
  providerId: string,
  input: {
    quantityMeasured: string;
    instrumentCategory: string;
    minRange?: number | null;
    maxRange?: number | null;
    unit: string;
    cmcUncertainty: string;
    verifiedOn?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string }> {
  const provider = await db.calibrationProvider.findFirst({
    where: { id: providerId, deletedAt: null },
  });
  if (!provider) throw new AppError('NOT_FOUND');

  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.providerAccreditationScope.create({
      data: {
        id,
        providerId,
        quantityMeasured: input.quantityMeasured.trim(),
        instrumentCategory: input.instrumentCategory.trim(),
        minRange: input.minRange ?? null,
        maxRange: input.maxRange ?? null,
        unit: input.unit.trim(),
        cmcUncertainty: input.cmcUncertainty.trim(),
        verifiedOn: input.verifiedOn ? isoToDateOnly(input.verifiedOn) : null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'SUPPLIER_SCOPE_ADDED',
      entityType: 'calibration_provider',
      entityId: providerId,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { quantityMeasured: input.quantityMeasured, unit: input.unit },
    });
  });
  return { id };
}

export async function listReferenceStandards(db: PrismaClient = getDb()) {
  const rows = await db.referenceStandard.findMany({
    include: {
      calibratedByProvider: { select: { name: true, qualificationStatus: true } },
      equipment: { select: { equipmentCode: true } },
    },
    orderBy: { standardCode: 'asc' },
  });
  return rows.map((r) => ({
    id: r.id,
    standardCode: r.standardCode,
    name: r.name,
    manufacturer: r.manufacturer,
    serialNumber: r.serialNumber,
    parameter: r.parameter,
    measurementRange: r.measurementRange,
    calibrationCertNumber: r.calibrationCertNumber,
    calibratedByProviderId: r.calibratedByProviderId,
    calibratedByProviderName: r.calibratedByProvider?.name ?? null,
    calibratedOn: dateOnlyToIso(r.calibratedOn),
    expiresOn: dateOnlyToIso(r.expiresOn),
    nmiTraceabilityRef: r.nmiTraceabilityRef,
    uncertaintyStatement: r.uncertaintyStatement,
    equipmentId: r.equipmentId,
    linkedEquipmentCode: r.equipment?.equipmentCode ?? null,
    status: r.status,
  }));
}

export async function createReferenceStandard(
  actor: AuditActor,
  input: {
    standardCode: string;
    name: string;
    manufacturer: string;
    serialNumber: string;
    parameter: string;
    measurementRange: string;
    calibrationCertNumber?: string | null;
    calibratedByProviderId?: string | null;
    calibratedOn?: string | null;
    expiresOn?: string | null;
    nmiTraceabilityRef?: string | null;
    uncertaintyStatement?: string | null;
    equipmentId?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string }> {
  const standardCode = input.standardCode.trim().toUpperCase();
  const dup = await db.referenceStandard.findUnique({ where: { standardCode } });
  if (dup) throw new AppError('CONFLICT', [{ field: 'standardCode', issue: 'already_exists' }]);

  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.referenceStandard.create({
      data: {
        id,
        standardCode,
        name: input.name.trim(),
        manufacturer: input.manufacturer.trim(),
        serialNumber: input.serialNumber.trim(),
        parameter: input.parameter.trim(),
        measurementRange: input.measurementRange.trim(),
        calibrationCertNumber: input.calibrationCertNumber?.trim() || null,
        calibratedByProviderId: input.calibratedByProviderId ?? null,
        calibratedOn: input.calibratedOn ? isoToDateOnly(input.calibratedOn) : null,
        expiresOn: input.expiresOn ? isoToDateOnly(input.expiresOn) : null,
        nmiTraceabilityRef: input.nmiTraceabilityRef?.trim() || null,
        uncertaintyStatement: input.uncertaintyStatement?.trim() || null,
        equipmentId: input.equipmentId ?? null,
        status: 'ACTIVE',
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'REFERENCE_STANDARD_CREATED',
      entityType: 'reference_standard',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { standardCode, name: input.name.trim() },
    });
  });
  return { id };
}

function parseMeasurementRange(
  raw: string | null | undefined,
): { min: number; max: number } | null {
  if (!raw) return null;
  const match = raw.match(/(-?\d+(?:\.\d+)?)\s*(?:to|-|–|—|\.\.)\s*(-?\d+(?:\.\d+)?)/i);
  if (!match) return null;
  const min = Number(match[1]);
  const max = Number(match[2]);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return null;
  return { min, max };
}

async function computeChainEvaluation(linkId: string, db: PrismaClient) {
  const allLinks = await db.traceabilityLink.findMany({
    include: {
      equipment: { select: { measurementRange: true, category: { select: { name: true } } } },
      calibrationRecord: { select: { performedOn: true } },
      certificate: { select: { id: true, deletedAt: true } },
      provider: {
        include: { scopes: { where: { isActive: true } } },
      },
      referenceStandard: true,
    },
  });

  const nodesById = new Map<string, TraceabilityLinkNodeInput>();
  for (const l of allLinks) {
    const equipmentRange = parseMeasurementRange(l.equipment.measurementRange);
    const standardRange = parseMeasurementRange(l.referenceStandard?.measurementRange);
    nodesById.set(l.id, {
      linkId: l.id,
      calibrationDateIso:
        dateOnlyToIso(l.calibrationRecord.performedOn) ?? new Date().toISOString().slice(0, 10),
      hasCertificate: Boolean(l.certificate),
      certificateWithdrawn: Boolean(l.certificate?.deletedAt),
      provider: l.provider
        ? {
            id: l.provider.id,
            name: l.provider.name,
            qualificationStatus: l.provider.qualificationStatus as SupplierQualificationStatus,
            accreditedUntilIso: dateOnlyToIso(l.provider.accreditedUntil),
            scopes: l.provider.scopes.map((s) => ({
              quantityMeasured: s.quantityMeasured,
              instrumentCategory: s.instrumentCategory,
              minRange: s.minRange !== null ? Number(s.minRange) : null,
              maxRange: s.maxRange !== null ? Number(s.maxRange) : null,
              isActive: s.isActive,
            })),
          }
        : null,
      requiredQuantity: l.referenceStandard?.parameter ?? l.equipment.category.name ?? null,
      requiredInstrumentCategory: l.equipment.category.name,
      requiredRangeMin: equipmentRange?.min ?? standardRange?.min ?? null,
      requiredRangeMax: equipmentRange?.max ?? standardRange?.max ?? null,
      referenceStandard: l.referenceStandard
        ? {
            id: l.referenceStandard.id,
            standardCode: l.referenceStandard.standardCode,
            status: l.referenceStandard.status,
            expiresOnIso: dateOnlyToIso(l.referenceStandard.expiresOn),
            nmiTraceabilityRef: l.referenceStandard.nmiTraceabilityRef,
          }
        : null,
      siEvidenceRef: l.siEvidenceRef,
      parentLinkId: l.parentLinkId,
    });
  }

  return evaluateTraceabilityChain(nodesById, linkId);
}

export async function listTraceabilityLinks(
  params: { equipmentId?: string; scope?: ActorAccessScope } = {},
  db: PrismaClient = getDb(),
) {
  const eqScope = equipmentScopeWhere(params.scope);
  const rows = await db.traceabilityLink.findMany({
    where: {
      ...(params.equipmentId ? { equipmentId: params.equipmentId } : {}),
      ...(eqScope ? { equipment: eqScope } : {}),
    },
    include: {
      equipment: { select: { equipmentCode: true, name: true, measurementRange: true } },
      calibrationRecord: {
        select: {
          performedOn: true,
          result: true,
          certificateNumber: true,
          uncertaintySummary: true,
        },
      },
      provider: { select: { name: true, qualificationStatus: true, accreditedUntil: true } },
      certificate: { select: { originalFilename: true, deletedAt: true } },
      referenceStandard: {
        select: {
          standardCode: true,
          name: true,
          nmiTraceabilityRef: true,
          expiresOn: true,
          status: true,
        },
      },
      verifiedBy: { select: { fullName: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 150,
  });

  return rows.map((r) => ({
    id: r.id,
    equipmentId: r.equipmentId,
    equipmentCode: r.equipment.equipmentCode,
    equipmentName: r.equipment.name,
    equipmentRange: r.equipment.measurementRange,
    calibrationRecordId: r.calibrationRecordId,
    calibrationDate: dateOnlyToIso(r.calibrationRecord.performedOn),
    calibrationResult: r.calibrationRecord.result,
    certificateNumber: r.calibrationRecord.certificateNumber,
    providerId: r.providerId,
    providerName: r.provider?.name ?? null,
    certificateId: r.certificateId,
    certificateFilename: r.certificate?.originalFilename ?? null,
    referenceStandardId: r.referenceStandardId,
    referenceStandardCode: r.referenceStandard?.standardCode ?? null,
    referenceStandardName: r.referenceStandard?.name ?? null,
    referenceStandardExpiresOn: dateOnlyToIso(r.referenceStandard?.expiresOn ?? null),
    nmiTraceabilityRef: r.referenceStandard?.nmiTraceabilityRef ?? null,
    parentLinkId: r.parentLinkId,
    siEvidenceRef: r.siEvidenceRef,
    verificationStatus: r.verificationStatus as TraceabilityVerificationStatus,
    verificationWarnings: Array.isArray(r.verificationWarnings) ? r.verificationWarnings : [],
    verifiedByName: r.verifiedBy?.fullName ?? null,
    verifiedAt: r.verifiedAt?.toISOString() ?? null,
    notes: r.notes,
  }));
}

export async function createTraceabilityLink(
  actor: AuditActor,
  input: {
    equipmentId: string;
    calibrationRecordId: string;
    providerId?: string | null;
    certificateId?: string | null;
    referenceStandardId?: string | null;
    parentLinkId?: string | null;
    siEvidenceRef?: string | null;
    notes?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{
  id: string;
  verificationStatus: TraceabilityVerificationStatus;
  warnings: readonly unknown[];
}> {
  const cal = await db.calibrationRecord.findFirst({
    where: { id: input.calibrationRecordId, equipmentId: input.equipmentId },
    select: {
      id: true,
      certificateId: true,
      calibrationProviderId: true,
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!cal) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'calibrationRecordId', issue: 'must_belong_to_equipment' },
    ]);
  }
  assertEquipmentScope(scopeFromActor(actor), cal.equipment);

  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.traceabilityLink.create({
      data: {
        id,
        equipmentId: input.equipmentId,
        calibrationRecordId: input.calibrationRecordId,
        providerId: input.providerId ?? cal.calibrationProviderId ?? null,
        certificateId: input.certificateId ?? cal.certificateId ?? null,
        referenceStandardId: input.referenceStandardId ?? null,
        parentLinkId: input.parentLinkId ?? null,
        siEvidenceRef: input.siEvidenceRef?.trim() || null,
        verificationStatus: 'PENDING',
        notes: input.notes?.trim() || null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'TRACEABILITY_LINK_CREATED',
      entityType: 'traceability_link',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { equipmentId: input.equipmentId, calibrationRecordId: input.calibrationRecordId },
    });
  });

  // Immediately evaluate warnings against provider scope, cert and reference standards.
  const evaluated = await computeChainEvaluation(id, db);
  await db.traceabilityLink.update({
    where: { id },
    data: {
      verificationStatus: evaluated.status === 'VERIFIED' ? 'PENDING' : evaluated.status,
      verificationWarnings: evaluated.issues as unknown as object[],
    },
  });

  return {
    id,
    verificationStatus: evaluated.status === 'VERIFIED' ? 'PENDING' : evaluated.status,
    warnings: evaluated.issues,
  };
}

export interface CalibrationTraceabilityGateResult {
  readonly status: TraceabilityVerificationStatus;
  readonly issues: readonly unknown[];
  readonly linkIds: readonly string[];
  readonly snapshot: {
    readonly calibrationRecordId: string;
    readonly evaluatedAt: string;
    readonly status: TraceabilityVerificationStatus;
    readonly issues: readonly unknown[];
    readonly linkIds: readonly string[];
  };
}

const STATUS_SEVERITY: Record<TraceabilityVerificationStatus, number> = {
  INVALID: 5,
  MISSING: 4,
  WARNING: 3,
  PENDING: 2,
  VERIFIED: 1,
};

/**
 * F-009: re-evaluates the full traceability chain for a calibration record at approval/issuance
 * time (never trusting a stale stored status), persists current results to traceability links,
 * and returns a historical snapshot for the approval audit trail.
 */
export async function evaluateCalibrationTraceability(
  actor: AuditActor,
  calibrationRecordId: string,
  db: PrismaClient = getDb(),
): Promise<CalibrationTraceabilityGateResult> {
  const links = await db.traceabilityLink.findMany({
    where: { calibrationRecordId },
    select: { id: true },
  });
  if (links.length === 0) {
    return {
      status: 'MISSING',
      issues: [
        {
          code: 'MISSING_REFERENCE_STANDARD',
          severity: 'ERROR',
          message:
            'No traceability link or reference standard evidence is recorded for this calibration record.',
        },
      ],
      linkIds: [],
      snapshot: {
        calibrationRecordId,
        evaluatedAt: new Date().toISOString(),
        status: 'MISSING',
        issues: [
          {
            code: 'MISSING_REFERENCE_STANDARD',
            severity: 'ERROR',
            message:
              'No traceability link or reference standard evidence is recorded for this calibration record.',
          },
        ],
        linkIds: [],
      },
    };
  }

  const evaluations: {
    linkId: string;
    status: TraceabilityVerificationStatus;
    issues: readonly unknown[];
  }[] = [];
  for (const link of links) {
    evaluations.push({ linkId: link.id, ...(await computeChainEvaluation(link.id, db)) });
  }
  const issues = evaluations.flatMap((e) => e.issues);
  const worstStatus = evaluations.reduce<TraceabilityVerificationStatus>(
    (worst, e) => (STATUS_SEVERITY[e.status] > STATUS_SEVERITY[worst] ? e.status : worst),
    'VERIFIED',
  );
  const now = new Date();
  await db.$transaction(async (tx) => {
    for (const e of evaluations) {
      await tx.traceabilityLink.update({
        where: { id: e.linkId },
        data: {
          verificationStatus: e.status,
          verificationWarnings: e.issues as unknown as object[],
          verifiedByUserId: actor.id,
          verifiedAt: now,
        },
      });
    }
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'TRACEABILITY_CHAIN_EVALUATED',
      entityType: 'calibration_record',
      entityId: calibrationRecordId,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { status: worstStatus, issueCount: issues.length, linkIds: links.map((l) => l.id) },
    });
  });

  return {
    status: worstStatus,
    issues,
    linkIds: links.map((l) => l.id),
    snapshot: {
      calibrationRecordId,
      evaluatedAt: now.toISOString(),
      status: worstStatus,
      issues,
      linkIds: links.map((l) => l.id),
    },
  };
}

export async function assertTraceabilityForApproval(
  actor: AuditActor,
  calibrationRecordId: string,
  justificationNotes: string | null | undefined,
  db: PrismaClient = getDb(),
): Promise<CalibrationTraceabilityGateResult> {
  const evaluation = await evaluateCalibrationTraceability(actor, calibrationRecordId, db);
  if (
    evaluation.status === 'INVALID' ||
    evaluation.status === 'MISSING' ||
    evaluation.status === 'PENDING'
  ) {
    const reasons = evaluation.issues
      .map((issue) => {
        const typed = issue as { code?: string; message?: string };
        return `[${typed.code ?? 'UNKNOWN'}] ${typed.message ?? String(issue)}`;
      })
      .join('; ');
    throw new AppError('CONFLICT', [
      {
        field: 'traceability',
        issue: `verification_${evaluation.status.toLowerCase()}: ${reasons || 'traceability evidence not verified'}`,
      },
    ]);
  }
  if (evaluation.status === 'WARNING' && !justificationNotes?.trim()) {
    throw new AppError('VALIDATION_FAILED', [
      {
        field: 'notes',
        issue: 'documented_justification_required_for_traceability_warnings',
      },
    ]);
  }
  return evaluation;
}

export async function verifyTraceabilityLink(
  actor: AuditActor,
  id: string,
  db: PrismaClient = getDb(),
) {
  const existing = await db.traceabilityLink.findUnique({
    where: { id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!existing) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), existing.equipment);

  const evaluated = await computeChainEvaluation(id, db);
  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.traceabilityLink.update({
      where: { id },
      data: {
        verificationStatus: evaluated.status,
        verificationWarnings: evaluated.issues as unknown as object[],
        verifiedByUserId: actor.id,
        verifiedAt: now,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'TRACEABILITY_LINK_VERIFIED',
      entityType: 'traceability_link',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { status: evaluated.status, issueCount: evaluated.issues.length },
    });
  });

  return evaluated;
}
