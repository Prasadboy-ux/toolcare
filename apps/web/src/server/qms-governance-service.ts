import {
  newUuidV7,
  type CapaStatus,
  type ComplaintStatus,
  type ControlledDocType,
  type DocumentRevisionStatus,
  type InternalAuditStatus,
  type ManagementReviewStatus,
  type NonconformityStatus,
  type RiskStatus,
} from '@toolcare/domain';
import type { PrismaClient } from '@toolcare/db';
import {
  assertEquipmentScope,
  assertNonconformityScope,
  assertRequestedDepartmentAllowed,
  equipmentScopeWhere,
  nonconformityScopeWhere,
  scopeFromActor,
  type ActorAccessScope,
} from './authorization';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import { getEnv } from './env';
import { dateOnlyToIso, isoToDateOnly } from './equipment-service';
import { validateCertificateUpload } from './file-validation';
import type { AuditActor } from './master-data-service';
import { AppError } from './route-guard';
import { getStorageAdapter, type StorageAdapter } from './storage';
import type { RoleName } from '@toolcare/domain';

/**
 * ISO/IEC 17025:2017 Phase 6 & 7 & Clause 7.9, 7.10, 8.2-8.9 service:
 * Nonconformities & Release control, CAPA, Customer Complaints, Controlled Document Control
 * (with immutable approved revisions & SHA-256 checksums), Risk Register, Internal Audits,
 * and Management Reviews.
 */

export async function listNonconformities(
  dbOrOptions: PrismaClient | { db?: PrismaClient; scope?: ActorAccessScope } = {},
  scopeParam?: ActorAccessScope,
) {
  const isPrismaClient = '$transaction' in dbOrOptions;
  const db = isPrismaClient ? dbOrOptions : (dbOrOptions.db ?? getDb());
  const scope = isPrismaClient ? scopeParam : dbOrOptions.scope;
  const ncScope = nonconformityScopeWhere(scope);
  const eqScope = equipmentScopeWhere(scope);

  const [ncs, complaints] = await Promise.all([
    db.nonconformity.findMany({
      where: ncScope ?? {},
      include: {
        equipment: { select: { equipmentCode: true, name: true, currentStatus: true } },
        openedBy: { select: { fullName: true } },
        releasedBy: { select: { fullName: true } },
        correctiveActions: {
          include: {
            owner: { select: { fullName: true } },
            verifiedEffective: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [{ openedAt: 'desc' }],
      take: 100,
    }),
    db.complaint.findMany({
      where: eqScope ? { OR: [{ equipmentId: null }, { equipment: eqScope }] } : {},
      include: {
        equipment: { select: { equipmentCode: true } },
        assignedUser: { select: { fullName: true } },
        closedBy: { select: { fullName: true } },
      },
      orderBy: [{ receivedOn: 'desc' }],
      take: 100,
    }),
  ]);

  return {
    nonconformities: ncs.map((n) => ({
      id: n.id,
      ncNumber: n.ncNumber,
      equipmentId: n.equipmentId,
      equipmentCode: n.equipment?.equipmentCode ?? null,
      equipmentName: n.equipment?.name ?? null,
      equipmentStatus: n.equipment?.currentStatus ?? null,
      sourceType: n.sourceType,
      status: n.status as NonconformityStatus,
      severity: n.severity,
      title: n.title,
      description: n.description,
      asFoundCondition: n.asFoundCondition,
      immediateContainment: n.immediateContainment,
      impactAssessmentSummary: n.impactAssessmentSummary,
      affectedRecordsScope: n.affectedRecordsScope,
      customerNotified: n.customerNotified,
      rootCauseAnalysis: n.rootCauseAnalysis,
      releaseDecision: n.releaseDecision,
      releasedByName: n.releasedBy?.fullName ?? null,
      releasedAt: n.releasedAt?.toISOString() ?? null,
      openedByName: n.openedBy.fullName,
      openedAt: n.openedAt.toISOString(),
      closedAt: n.closedAt?.toISOString() ?? null,
      capas: n.correctiveActions.map((c) => ({
        id: c.id,
        capaCode: c.capaCode,
        title: c.title,
        actionPlan: c.actionPlan,
        rootCauseSummary: c.rootCauseSummary,
        ownerName: c.owner.fullName,
        targetDate: dateOnlyToIso(c.targetDate)!,
        effectivenessReviewNotes: c.effectivenessReviewNotes,
        verifiedEffectiveByName: c.verifiedEffective?.fullName ?? null,
        status: c.status as CapaStatus,
      })),
    })),
    complaints: complaints.map((c) => ({
      id: c.id,
      complaintNumber: c.complaintNumber,
      complainantName: c.complainantName,
      complainantContact: c.complainantContact,
      receivedOn: dateOnlyToIso(c.receivedOn)!,
      summary: c.summary,
      equipmentCode: c.equipment?.equipmentCode ?? null,
      investigationNotes: c.investigationNotes,
      assignedToName: c.assignedUser?.fullName ?? null,
      responseSentOn: dateOnlyToIso(c.responseSentOn),
      resolutionSummary: c.resolutionSummary,
      closedByName: c.closedBy?.fullName ?? null,
      status: c.status as ComplaintStatus,
    })),
  };
}

export async function createNonconformity(
  actor: AuditActor,
  input: {
    equipmentId?: string | null;
    calibrationRecordId?: string | null;
    sourceType: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    title: string;
    description: string;
    asFoundCondition?: string | null;
    immediateContainment?: string | null;
    restrictEquipment?: boolean;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string; ncNumber: string }> {
  if (input.equipmentId) {
    const targetEq = await db.equipment.findFirst({
      where: { id: input.equipmentId, deletedAt: null },
      select: { id: true, departmentId: true, ownerUserId: true, custodianUserId: true },
    });
    if (targetEq) {
      assertEquipmentScope(scopeFromActor(actor), targetEq);
    }
  }

  const now = new Date();
  const id = newUuidV7(now.getTime());
  const ncNumber = `NC-${now.getUTCFullYear()}-${id.slice(-6).toUpperCase()}`;

  await db.$transaction(async (tx) => {
    await tx.nonconformity.create({
      data: {
        id,
        ncNumber,
        equipmentId: input.equipmentId ?? null,
        calibrationRecordId: input.calibrationRecordId ?? null,
        sourceType: input.sourceType.trim(),
        status: input.immediateContainment ? 'CONTAINMENT' : 'OPEN',
        severity: input.severity,
        title: input.title.trim(),
        description: input.description.trim(),
        asFoundCondition: input.asFoundCondition?.trim() || null,
        immediateContainment: input.immediateContainment?.trim() || null,
        openedByUserId: actor.id,
      },
    });

    if (input.equipmentId && input.restrictEquipment !== false) {
      const eq = await tx.equipment.findFirst({
        where: { id: input.equipmentId, deletedAt: null },
      });
      if (eq) {
        await tx.equipment.update({
          where: { id: eq.id },
          data: {
            currentStatus: 'OUT_OF_SERVICE',
            restrictedUse: true,
            restrictionText: `Containment (${ncNumber}): ${input.immediateContainment?.trim() || input.title.trim()}`,
          },
        });
        await tx.equipmentStatusHistory.create({
          data: {
            id: newUuidV7(now.getTime()),
            equipmentId: eq.id,
            previousStatus: eq.currentStatus,
            newStatus: 'OUT_OF_SERVICE',
            restrictedUse: true,
            restrictionText: `Nonconformity ${ncNumber}`,
            reason: 'NONCONFORMITY_CONTAINMENT',
            changedByUserId: actor.id,
            changedAt: now,
          },
        });
      }
    }

    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'NONCONFORMITY_OPENED',
      entityType: 'nonconformity',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { ncNumber, severity: input.severity, equipmentId: input.equipmentId ?? null },
    });
  });

  return { id, ncNumber };
}

export async function updateNonconformityWorkflow(
  actor: AuditActor,
  input: {
    id: string;
    status?: NonconformityStatus;
    immediateContainment?: string | null;
    impactAssessmentSummary?: string | null;
    affectedRecordsScope?: string | null;
    customerNotified?: boolean;
    rootCauseAnalysis?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<void> {
  const existing = await db.nonconformity.findUnique({
    where: { id: input.id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!existing) throw new AppError('NOT_FOUND');
  assertNonconformityScope(scopeFromActor(actor), existing);
  if (existing.status === 'CLOSED') {
    throw new AppError('CONFLICT', [{ field: 'status', issue: 'already_closed' }]);
  }
  if (input.status === 'CLOSED') {
    throw new AppError('FORBIDDEN', [
      { field: 'status', issue: 'use_authorized_release_and_closure_workflow' },
    ]);
  }

  await db.$transaction(async (tx) => {
    await tx.nonconformity.update({
      where: { id: input.id },
      data: {
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.immediateContainment !== undefined
          ? { immediateContainment: input.immediateContainment?.trim() || null }
          : {}),
        ...(input.impactAssessmentSummary !== undefined
          ? { impactAssessmentSummary: input.impactAssessmentSummary?.trim() || null }
          : {}),
        ...(input.affectedRecordsScope !== undefined
          ? { affectedRecordsScope: input.affectedRecordsScope?.trim() || null }
          : {}),
        ...(input.customerNotified !== undefined
          ? {
              customerNotified: input.customerNotified,
              ...(input.customerNotified ? { customerNotifiedAt: new Date() } : {}),
            }
          : {}),
        ...(input.rootCauseAnalysis !== undefined
          ? { rootCauseAnalysis: input.rootCauseAnalysis?.trim() || null }
          : {}),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'NONCONFORMITY_UPDATED',
      entityType: 'nonconformity',
      entityId: input.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { ncNumber: existing.ncNumber, status: input.status ?? existing.status },
    });
  });
}

export async function releaseNonconformingEquipment(
  actor: AuditActor,
  id: string,
  input: {
    releaseDecision:
      'RELEASE_UNRESTRICTED' | 'RELEASE_RESTRICTED' | 'KEEP_OUT_OF_SERVICE' | 'RETIRE';
    restrictionText?: string | null;
    closureNotes: string;
  },
  db: PrismaClient = getDb(),
): Promise<void> {
  const existing = await db.nonconformity.findUnique({
    where: { id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
      correctiveActions: { select: { id: true, status: true } },
    },
  });
  if (!existing) throw new AppError('NOT_FOUND');
  assertNonconformityScope(scopeFromActor(actor), existing);
  if (existing.status === 'CLOSED') {
    throw new AppError('CONFLICT', [{ field: 'status', issue: 'already_closed' }]);
  }
  if (!existing.impactAssessmentSummary) {
    throw new AppError('CONFLICT', [
      { field: 'impactAssessmentSummary', issue: 'impact_assessment_required_before_release' },
    ]);
  }
  const hasUnverifiedCapa = existing.correctiveActions.some(
    (c) => c.status !== 'VERIFIED_EFFECTIVE' && c.status !== 'CLOSED',
  );
  if (hasUnverifiedCapa) {
    throw new AppError('CONFLICT', [
      { field: 'capas', issue: 'assigned_capas_must_be_verified_effective_first' },
    ]);
  }
  if (
    input.releaseDecision === 'RELEASE_RESTRICTED' &&
    (!input.restrictionText || !input.restrictionText.trim())
  ) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'restrictionText', issue: 'required_for_restricted_release' },
    ]);
  }

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.nonconformity.update({
      where: { id },
      data: {
        status: 'CLOSED',
        releaseDecision: input.releaseDecision,
        releasedByUserId: actor.id,
        releasedAt: now,
        closedAt: now,
      },
    });
    if (existing.equipmentId) {
      const eq = await tx.equipment.findUnique({ where: { id: existing.equipmentId } });
      if (eq) {
        const nextStatus =
          input.releaseDecision === 'KEEP_OUT_OF_SERVICE' || input.releaseDecision === 'RETIRE'
            ? 'OUT_OF_SERVICE'
            : 'AVAILABLE';
        const nextRestricted =
          input.releaseDecision === 'RELEASE_RESTRICTED' ||
          input.releaseDecision === 'KEEP_OUT_OF_SERVICE' ||
          input.releaseDecision === 'RETIRE';
        const nextRestrictionText =
          input.releaseDecision === 'RELEASE_UNRESTRICTED'
            ? null
            : (input.restrictionText?.trim() ?? `Restricted via ${existing.ncNumber}`);
        await tx.equipment.update({
          where: { id: eq.id },
          data: {
            currentStatus: nextStatus,
            restrictedUse: nextRestricted,
            restrictionText: nextRestrictionText,
            ...(input.releaseDecision === 'RETIRE'
              ? { retiredAt: now, retirementReason: input.closureNotes.trim() }
              : {}),
          },
        });
        await tx.equipmentStatusHistory.create({
          data: {
            id: newUuidV7(now.getTime()),
            equipmentId: eq.id,
            previousStatus: eq.currentStatus,
            newStatus: nextStatus,
            restrictedUse: nextRestricted,
            restrictionText: nextRestrictionText,
            reason: `NC_${input.releaseDecision}`,
            changedByUserId: actor.id,
            changedAt: now,
          },
        });
      }
    }
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'NONCONFORMITY_RELEASED_AND_CLOSED',
      entityType: 'nonconformity',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { ncNumber: existing.ncNumber, releaseDecision: input.releaseDecision },
    });
  });
}

export async function createCapaRecord(
  actor: AuditActor,
  input: {
    nonconformityId?: string | null;
    internalAuditId?: string | null;
    complaintId?: string | null;
    title: string;
    actionPlan: string;
    rootCauseSummary?: string | null;
    ownerUserId?: string;
    targetDate: string;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string; capaCode: string }> {
  const now = new Date();
  const id = newUuidV7(now.getTime());
  const capaCode = `CAPA-${now.getUTCFullYear()}-${id.slice(-6).toUpperCase()}`;

  await db.$transaction(async (tx) => {
    await tx.correctiveAction.create({
      data: {
        id,
        capaCode,
        nonconformityId: input.nonconformityId ?? null,
        internalAuditId: input.internalAuditId ?? null,
        complaintId: input.complaintId ?? null,
        title: input.title.trim(),
        actionPlan: input.actionPlan.trim(),
        rootCauseSummary: input.rootCauseSummary?.trim() || null,
        ownerUserId: input.ownerUserId ?? actor.id,
        targetDate: isoToDateOnly(input.targetDate),
        status: 'OPEN',
      },
    });
    if (input.nonconformityId) {
      await tx.nonconformity.update({
        where: { id: input.nonconformityId },
        data: { status: 'CAPA_ASSIGNED' },
      });
    }
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CAPA_CREATED',
      entityType: 'corrective_action',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { capaCode, nonconformityId: input.nonconformityId ?? null },
    });
  });

  return { id, capaCode };
}

export async function updateCapaStatus(
  actor: AuditActor,
  input: {
    id: string;
    status: CapaStatus;
    effectivenessReviewNotes?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<void> {
  const existing = await db.correctiveAction.findUnique({ where: { id: input.id } });
  if (!existing) throw new AppError('NOT_FOUND');

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.correctiveAction.update({
      where: { id: input.id },
      data: {
        status: input.status,
        ...(input.status === 'IMPLEMENTED' ? { implementedAt: now } : {}),
        ...(input.effectivenessReviewNotes !== undefined
          ? { effectivenessReviewNotes: input.effectivenessReviewNotes?.trim() || null }
          : {}),
        ...(input.status === 'VERIFIED_EFFECTIVE'
          ? { verifiedEffectiveByUserId: actor.id, verifiedEffectiveAt: now }
          : {}),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CAPA_STATUS_UPDATED',
      entityType: 'corrective_action',
      entityId: input.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { capaCode: existing.capaCode, oldStatus: existing.status, newStatus: input.status },
    });
  });
}

export async function createComplaint(
  actor: AuditActor,
  input: {
    complainantName: string;
    complainantContact?: string | null;
    receivedOn: string;
    summary: string;
    equipmentId?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string; complaintNumber: string }> {
  const now = new Date();
  const id = newUuidV7(now.getTime());
  const complaintNumber = `CMP-${now.getUTCFullYear()}-${id.slice(-6).toUpperCase()}`;

  await db.$transaction(async (tx) => {
    await tx.complaint.create({
      data: {
        id,
        complaintNumber,
        complainantName: input.complainantName.trim(),
        complainantContact: input.complainantContact?.trim() || null,
        receivedOn: isoToDateOnly(input.receivedOn),
        summary: input.summary.trim(),
        equipmentId: input.equipmentId ?? null,
        status: 'RECEIVED',
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'COMPLAINT_LOGGED',
      entityType: 'complaint',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { complaintNumber },
    });
  });
  return { id, complaintNumber };
}

export async function updateComplaint(
  actor: AuditActor,
  input: {
    id: string;
    status: ComplaintStatus;
    investigationNotes?: string | null;
    resolutionSummary?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<void> {
  const existing = await db.complaint.findUnique({ where: { id: input.id } });
  if (!existing) throw new AppError('NOT_FOUND');

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.complaint.update({
      where: { id: input.id },
      data: {
        status: input.status,
        ...(input.investigationNotes !== undefined
          ? { investigationNotes: input.investigationNotes?.trim() || null }
          : {}),
        ...(input.resolutionSummary !== undefined
          ? { resolutionSummary: input.resolutionSummary?.trim() || null }
          : {}),
        ...(input.status === 'RESPONSE_SENT' ? { responseSentOn: now } : {}),
        ...(input.status === 'CLOSED' ? { closedByUserId: actor.id, closedAt: now } : {}),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'COMPLAINT_UPDATED',
      entityType: 'complaint',
      entityId: input.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { complaintNumber: existing.complaintNumber, status: input.status },
    });
  });
}

// --- Controlled Documents (ISO 8.2 / 8.3 / 8.4) ---

export async function listControlledDocuments(
  dbOrOptions: PrismaClient | { db?: PrismaClient; scope?: ActorAccessScope } = {},
  scopeParam?: ActorAccessScope,
) {
  const isPrismaClient = '$transaction' in dbOrOptions;
  const db = isPrismaClient ? dbOrOptions : (dbOrOptions.db ?? getDb());
  const scope = isPrismaClient ? scopeParam : dbOrOptions.scope;
  const rows = await db.controlledDocument.findMany({
    where:
      scope?.kind === 'DEPARTMENT'
        ? {
            AND: [
              {
                OR: [
                  { isConfidential: false },
                  { ownerUserId: scope.actorId },
                  { revisions: { some: { distributedToRoles: { has: scope.role } } } },
                ],
              },
              {
                OR: [
                  { departmentId: null },
                  { departmentId: scope.departmentId },
                  { ownerUserId: scope.actorId },
                ],
              },
            ],
          }
        : {},
    include: {
      department: { select: { name: true } },
      owner: { select: { fullName: true } },
      revisions: {
        include: {
          draftedBy: { select: { fullName: true } },
          approvedBy: { select: { fullName: true } },
        },
        orderBy: { revisionNumber: 'desc' },
      },
    },
    orderBy: [{ isObsolete: 'asc' }, { docCode: 'asc' }],
    take: 150,
  });

  return rows.map((d) => ({
    id: d.id,
    docCode: d.docCode,
    title: d.title,
    docType: d.docType as ControlledDocType,
    departmentName: d.department?.name ?? null,
    ownerName: d.owner.fullName,
    isConfidential: d.isConfidential,
    retentionYears: d.retentionYears,
    currentRevisionId: d.currentRevisionId,
    isObsolete: d.isObsolete,
    obsoletedAt: d.obsoletedAt?.toISOString() ?? null,
    revisions: d.revisions.map((r) => ({
      id: r.id,
      revisionNumber: r.revisionNumber,
      status: r.status as DocumentRevisionStatus,
      summaryOfChanges: r.summaryOfChanges,
      originalFilename: r.originalFilename,
      sha256: r.sha256,
      sizeBytes: r.sizeBytes !== null ? Number(r.sizeBytes) : null,
      distributedToRoles: r.distributedToRoles,
      draftedByName: r.draftedBy.fullName,
      approvedByName: r.approvedBy?.fullName ?? null,
      approvedAt: r.approvedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  }));
}

export async function createControlledDocument(
  actor: AuditActor,
  input: {
    docCode: string;
    title: string;
    docType: ControlledDocType;
    departmentId?: string | null;
    isConfidential?: boolean;
    retentionYears?: number;
    summaryOfChanges: string;
    distributedToRoles?: readonly string[];
    attachment?: { rawFilename: string; bytes: Buffer; declaredMimeType?: string | null };
  },
  options: { db?: PrismaClient; storage?: StorageAdapter } = {},
): Promise<{ documentId: string; revisionId: string }> {
  const db = options.db ?? getDb();
  const storage = options.storage ?? getStorageAdapter();
  assertRequestedDepartmentAllowed(scopeFromActor(actor), input.departmentId);
  const docCode = input.docCode.trim().toUpperCase();
  const existing = await db.controlledDocument.findUnique({ where: { docCode } });
  if (existing) throw new AppError('CONFLICT', [{ field: 'docCode', issue: 'already_exists' }]);

  let uploaded: {
    storageKey: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
  } | null = null;
  if (input.attachment) {
    const validated = validateCertificateUpload({
      rawFilename: input.attachment.rawFilename,
      bytes: input.attachment.bytes,
      maxBytes: getEnv().UPLOAD_MAX_BYTES,
      declaredMimeType: input.attachment.declaredMimeType,
    });
    if (!validated.ok) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'file', issue: validated.reason }]);
    }
    const { storageKey } = await storage.put(validated.value.extension, input.attachment.bytes);
    uploaded = {
      storageKey,
      originalFilename: validated.value.originalFilename,
      mimeType: validated.value.mimeType,
      sizeBytes: validated.value.sizeBytes,
      sha256: validated.value.sha256,
    };
  }

  const documentId = newUuidV7();
  const revisionId = newUuidV7();
  try {
    await db.$transaction(async (tx) => {
      await tx.controlledDocument.create({
        data: {
          id: documentId,
          docCode,
          title: input.title.trim(),
          docType: input.docType,
          departmentId: input.departmentId ?? null,
          ownerUserId: actor.id,
          isConfidential: input.isConfidential ?? false,
          retentionYears: input.retentionYears ?? 7,
        },
      });
      await tx.documentRevision.create({
        data: {
          id: revisionId,
          documentId,
          revisionNumber: 1,
          status: 'DRAFT',
          summaryOfChanges: input.summaryOfChanges.trim(),
          ...(uploaded
            ? {
                originalFilename: uploaded.originalFilename,
                storageKey: uploaded.storageKey,
                mimeType: uploaded.mimeType,
                sizeBytes: BigInt(uploaded.sizeBytes),
                sha256: uploaded.sha256,
              }
            : {}),
          distributedToRoles: [...(input.distributedToRoles ?? [])],
          draftedByUserId: actor.id,
        },
      });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'CONTROLLED_DOCUMENT_CREATED',
        entityType: 'controlled_document',
        entityId: documentId,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
        summary: { docCode, docType: input.docType, revisionNumber: 1 },
      });
    });
  } catch (error) {
    if (uploaded) await storage.delete(uploaded.storageKey);
    throw error;
  }

  return { documentId, revisionId };
}

export async function addControlledDocumentRevision(
  actor: AuditActor,
  documentId: string,
  input: {
    summaryOfChanges: string;
    distributedToRoles?: readonly string[];
    attachment?: { rawFilename: string; bytes: Buffer; declaredMimeType?: string | null };
  },
  options: { db?: PrismaClient; storage?: StorageAdapter } = {},
): Promise<{ revisionId: string; revisionNumber: number }> {
  const db = options.db ?? getDb();
  const storage = options.storage ?? getStorageAdapter();
  const doc = await db.controlledDocument.findUnique({
    where: { id: documentId },
    include: { revisions: { orderBy: { revisionNumber: 'desc' }, take: 1 } },
  });
  if (!doc) throw new AppError('NOT_FOUND');
  assertRequestedDepartmentAllowed(scopeFromActor(actor), doc.departmentId);
  if (doc.isObsolete) {
    throw new AppError('CONFLICT', [{ field: 'document', issue: 'document_is_obsolete' }]);
  }

  const nextRevision = (doc.revisions[0]?.revisionNumber ?? 0) + 1;
  let uploaded: {
    storageKey: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
  } | null = null;
  if (input.attachment) {
    const validated = validateCertificateUpload({
      rawFilename: input.attachment.rawFilename,
      bytes: input.attachment.bytes,
      maxBytes: getEnv().UPLOAD_MAX_BYTES,
      declaredMimeType: input.attachment.declaredMimeType,
    });
    if (!validated.ok) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'file', issue: validated.reason }]);
    }
    const { storageKey } = await storage.put(validated.value.extension, input.attachment.bytes);
    uploaded = {
      storageKey,
      originalFilename: validated.value.originalFilename,
      mimeType: validated.value.mimeType,
      sizeBytes: validated.value.sizeBytes,
      sha256: validated.value.sha256,
    };
  }

  const revisionId = newUuidV7();
  try {
    await db.$transaction(async (tx) => {
      await tx.documentRevision.create({
        data: {
          id: revisionId,
          documentId,
          revisionNumber: nextRevision,
          status: 'DRAFT',
          summaryOfChanges: input.summaryOfChanges.trim(),
          ...(uploaded
            ? {
                originalFilename: uploaded.originalFilename,
                storageKey: uploaded.storageKey,
                mimeType: uploaded.mimeType,
                sizeBytes: BigInt(uploaded.sizeBytes),
                sha256: uploaded.sha256,
              }
            : {}),
          distributedToRoles: [...(input.distributedToRoles ?? [])],
          draftedByUserId: actor.id,
        },
      });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'DOCUMENT_REVISION_CREATED',
        entityType: 'document_revision',
        entityId: revisionId,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
        summary: { docCode: doc.docCode, revisionNumber: nextRevision },
      });
    });
  } catch (error) {
    if (uploaded) await storage.delete(uploaded.storageKey);
    throw error;
  }

  return { revisionId, revisionNumber: nextRevision };
}

export async function approveOrObsoleteDocumentRevision(
  actor: AuditActor,
  revisionId: string,
  action: 'APPROVE' | 'OBSOLETE',
  db: PrismaClient = getDb(),
): Promise<void> {
  const rev = await db.documentRevision.findUnique({
    where: { id: revisionId },
    include: { document: true },
  });
  if (!rev) throw new AppError('NOT_FOUND');

  const now = new Date();
  await db.$transaction(async (tx) => {
    if (action === 'APPROVE') {
      if (rev.status !== 'DRAFT' && rev.status !== 'IN_REVIEW') {
        throw new AppError('CONFLICT', [{ field: 'status', issue: 'must_be_draft_or_in_review' }]);
      }
      if (rev.document.currentRevisionId) {
        await tx.documentRevision.updateMany({
          where: { id: rev.document.currentRevisionId, status: 'APPROVED' },
          data: { status: 'OBSOLETE' },
        });
      }
      await tx.documentRevision.update({
        where: { id: revisionId },
        data: { status: 'APPROVED', approvedByUserId: actor.id, approvedAt: now },
      });
      await tx.controlledDocument.update({
        where: { id: rev.documentId },
        data: { currentRevisionId: revisionId },
      });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'DOCUMENT_REVISION_APPROVED',
        entityType: 'document_revision',
        entityId: revisionId,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
        summary: { docCode: rev.document.docCode, revisionNumber: rev.revisionNumber },
      });
    } else {
      await tx.documentRevision.update({
        where: { id: revisionId },
        data: { status: 'OBSOLETE' },
      });
      if (rev.document.currentRevisionId === revisionId) {
        await tx.controlledDocument.update({
          where: { id: rev.documentId },
          data: { isObsolete: true, obsoletedAt: now, currentRevisionId: null },
        });
      }
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'DOCUMENT_REVISION_OBSOLETED',
        entityType: 'document_revision',
        entityId: revisionId,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
        summary: { docCode: rev.document.docCode, revisionNumber: rev.revisionNumber },
      });
    }
  });
}

// --- Governance: Risks, Internal Audits & Management Reviews (Clauses 8.5, 8.8, 8.9) ---

export async function listGovernanceData(db: PrismaClient = getDb()) {
  const [risks, audits, reviews] = await Promise.all([
    db.riskRegisterEntry.findMany({
      include: { owner: { select: { fullName: true } } },
      orderBy: [{ riskScore: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    }),
    db.internalAudit.findMany({
      include: {
        leadAuditor: { select: { fullName: true } },
        closedBy: { select: { fullName: true } },
      },
      orderBy: [{ scheduledDate: 'desc' }],
      take: 100,
    }),
    db.managementReview.findMany({
      include: {
        chairedBy: { select: { fullName: true } },
        approvedBy: { select: { fullName: true } },
      },
      orderBy: [{ meetingDate: 'desc' }],
      take: 100,
    }),
  ]);

  return {
    risks: risks.map((r) => ({
      id: r.id,
      riskCode: r.riskCode,
      title: r.title,
      category: r.category,
      description: r.description,
      likelihood: r.likelihood,
      impact: r.impact,
      riskScore: r.riskScore,
      mitigationPlan: r.mitigationPlan,
      ownerName: r.owner.fullName,
      status: r.status as RiskStatus,
      reviewDate: dateOnlyToIso(r.reviewDate),
    })),
    audits: audits.map((a) => ({
      id: a.id,
      auditCode: a.auditCode,
      title: a.title,
      scopeClauses: a.scopeClauses,
      scheduledDate: dateOnlyToIso(a.scheduledDate)!,
      conductedDate: dateOnlyToIso(a.conductedDate),
      leadAuditorName: a.leadAuditor.fullName,
      summary: a.summary,
      findingsCount: a.findingsCount,
      nonconformitiesRaised: a.nonconformitiesRaised,
      status: a.status as InternalAuditStatus,
      closedByName: a.closedBy?.fullName ?? null,
    })),
    reviews: reviews.map((m) => ({
      id: m.id,
      reviewCode: m.reviewCode,
      title: m.title,
      meetingDate: dateOnlyToIso(m.meetingDate)!,
      chairedByName: m.chairedBy.fullName,
      attendeesSummary: m.attendeesSummary,
      inputsSummary: m.inputsSummary,
      outputsSummary: m.outputsSummary,
      improvementDecisions: m.improvementDecisions,
      resourceDecisions: m.resourceDecisions,
      status: m.status as ManagementReviewStatus,
      approvedByName: m.approvedBy?.fullName ?? null,
    })),
  };
}

export async function createRiskEntry(
  actor: AuditActor,
  input: {
    riskCode: string;
    title: string;
    category: string;
    description: string;
    likelihood: number;
    impact: number;
    mitigationPlan: string;
    reviewDate?: string | null;
  },
  db: PrismaClient = getDb(),
) {
  const riskCode = input.riskCode.trim().toUpperCase();
  const dup = await db.riskRegisterEntry.findUnique({ where: { riskCode } });
  if (dup) throw new AppError('CONFLICT', [{ field: 'riskCode', issue: 'already_exists' }]);

  const id = newUuidV7();
  const riskScore = input.likelihood * input.impact;
  await db.$transaction(async (tx) => {
    await tx.riskRegisterEntry.create({
      data: {
        id,
        riskCode,
        title: input.title.trim(),
        category: input.category.trim(),
        description: input.description.trim(),
        likelihood: input.likelihood,
        impact: input.impact,
        riskScore,
        mitigationPlan: input.mitigationPlan.trim(),
        ownerUserId: actor.id,
        status: 'IDENTIFIED',
        reviewDate: input.reviewDate ? isoToDateOnly(input.reviewDate) : null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'RISK_CREATED',
      entityType: 'risk_register_entry',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { riskCode, riskScore },
    });
  });
  return { id, riskCode, riskScore };
}

export async function createInternalAudit(
  actor: AuditActor,
  input: {
    auditCode: string;
    title: string;
    scopeClauses: readonly string[];
    scheduledDate: string;
    summary?: string | null;
  },
  db: PrismaClient = getDb(),
) {
  const auditCode = input.auditCode.trim().toUpperCase();
  const dup = await db.internalAudit.findUnique({ where: { auditCode } });
  if (dup) throw new AppError('CONFLICT', [{ field: 'auditCode', issue: 'already_exists' }]);

  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.internalAudit.create({
      data: {
        id,
        auditCode,
        title: input.title.trim(),
        scopeClauses: [...input.scopeClauses],
        scheduledDate: isoToDateOnly(input.scheduledDate),
        leadAuditorUserId: actor.id,
        summary: input.summary?.trim() || null,
        status: 'PLANNED',
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'INTERNAL_AUDIT_CREATED',
      entityType: 'internal_audit',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { auditCode, scheduledDate: input.scheduledDate },
    });
  });
  return { id, auditCode };
}

export async function createManagementReview(
  actor: AuditActor,
  input: {
    reviewCode: string;
    title: string;
    meetingDate: string;
    attendeesSummary: string;
    inputsSummary: string;
    outputsSummary: string;
    improvementDecisions?: string | null;
    resourceDecisions?: string | null;
  },
  db: PrismaClient = getDb(),
) {
  const reviewCode = input.reviewCode.trim().toUpperCase();
  const dup = await db.managementReview.findUnique({ where: { reviewCode } });
  if (dup) throw new AppError('CONFLICT', [{ field: 'reviewCode', issue: 'already_exists' }]);

  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.managementReview.create({
      data: {
        id,
        reviewCode,
        title: input.title.trim(),
        meetingDate: isoToDateOnly(input.meetingDate),
        chairedByUserId: actor.id,
        attendeesSummary: input.attendeesSummary.trim(),
        inputsSummary: input.inputsSummary.trim(),
        outputsSummary: input.outputsSummary.trim(),
        improvementDecisions: input.improvementDecisions?.trim() || null,
        resourceDecisions: input.resourceDecisions?.trim() || null,
        status: 'HELD',
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'MANAGEMENT_REVIEW_CREATED',
      entityType: 'management_review',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { reviewCode, meetingDate: input.meetingDate },
    });
  });
  return { id, reviewCode };
}

export async function approveGovernanceItem(
  actor: AuditActor,
  input: {
    kind: 'INTERNAL_AUDIT' | 'MANAGEMENT_REVIEW';
    id: string;
    findingsCount?: number;
    nonconformitiesRaised?: number;
    summary?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<void> {
  const now = new Date();
  if (input.kind === 'INTERNAL_AUDIT') {
    const existing = await db.internalAudit.findUnique({ where: { id: input.id } });
    if (!existing) throw new AppError('NOT_FOUND');
    await db.$transaction(async (tx) => {
      await tx.internalAudit.update({
        where: { id: input.id },
        data: {
          status: 'COMPLETED',
          conductedDate: existing.conductedDate ?? now,
          ...(input.findingsCount !== undefined ? { findingsCount: input.findingsCount } : {}),
          ...(input.nonconformitiesRaised !== undefined
            ? { nonconformitiesRaised: input.nonconformitiesRaised }
            : {}),
          ...(input.summary !== undefined ? { summary: input.summary?.trim() || null } : {}),
          closedByUserId: actor.id,
          closedAt: now,
        },
      });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'INTERNAL_AUDIT_COMPLETED',
        entityType: 'internal_audit',
        entityId: input.id,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
      });
    });
  } else {
    const existing = await db.managementReview.findUnique({ where: { id: input.id } });
    if (!existing) throw new AppError('NOT_FOUND');
    await db.$transaction(async (tx) => {
      await tx.managementReview.update({
        where: { id: input.id },
        data: {
          status: 'CLOSED',
          approvedByUserId: actor.id,
          approvedAt: now,
        },
      });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'MANAGEMENT_REVIEW_APPROVED',
        entityType: 'management_review',
        entityId: input.id,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
      });
    });
  }
}

const CONFIDENTIAL_DOC_ROLES = new Set<RoleName>([
  'SUPER_ADMIN',
  'ADMIN',
  'QA_MANAGER',
  'QA_ENGINEER',
]);

export async function downloadControlledRevisionStream(
  actor: AuditActor & { role: RoleName },
  revisionId: string,
  options: { db?: PrismaClient; storage?: StorageAdapter } = {},
): Promise<{
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  stream: ReadableStream<Uint8Array>;
}> {
  const db = options.db ?? getDb();
  const storage = options.storage ?? getStorageAdapter();

  const rev = await db.documentRevision.findUnique({
    where: { id: revisionId },
    include: { document: true },
  });
  if (!rev || !rev.storageKey || !rev.originalFilename || !rev.mimeType || !rev.sha256) {
    throw new AppError('NOT_FOUND');
  }
  if (
    rev.document.isConfidential &&
    !CONFIDENTIAL_DOC_ROLES.has(actor.role) &&
    rev.document.ownerUserId !== actor.id &&
    !rev.distributedToRoles.includes(actor.role)
  ) {
    throw new AppError('FORBIDDEN', [{ field: 'document', issue: 'confidential_access_denied' }]);
  }
  if (
    rev.document.departmentId &&
    rev.document.ownerUserId !== actor.id &&
    !rev.distributedToRoles.includes(actor.role)
  ) {
    assertRequestedDepartmentAllowed(scopeFromActor(actor), rev.document.departmentId);
  }

  let stream: ReadableStream<Uint8Array>;
  let sizeBytes = Number(rev.sizeBytes ?? 0);
  if (storage.getStream) {
    const opened = await storage.getStream(rev.storageKey);
    stream = opened.stream;
    sizeBytes = opened.sizeBytes;
  } else {
    const bytes = await storage.get(rev.storageKey);
    sizeBytes = bytes.byteLength;
    stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(bytes));
        controller.close();
      },
    });
  }

  await db.$transaction(async (tx) => {
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CONTROLLED_DOCUMENT_DOWNLOADED',
      entityType: 'document_revision',
      entityId: rev.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        docCode: rev.document.docCode,
        revisionNumber: rev.revisionNumber,
        sha256: rev.sha256,
      },
    });
  });

  return {
    originalFilename: rev.originalFilename,
    mimeType: rev.mimeType,
    sizeBytes,
    sha256: rev.sha256,
    stream,
  };
}
