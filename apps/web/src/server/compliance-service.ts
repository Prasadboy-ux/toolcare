import { newUuidV7, type IsoApplicabilityMode, type IsoComplianceStatus } from '@toolcare/domain';
import type { PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import { dateOnlyToIso, isoToDateOnly } from './equipment-service';
import type { AuditActor } from './master-data-service';
import { AppError } from './route-guard';

/**
 * ISO/IEC 17025:2017 Clauses 4 (Impartiality & Confidentiality), 5 (Structural & Laboratory Scope),
 * and Requirements Traceability & Evidence Register.
 *
 * Never marks a clause VERIFIED automatically: verification requires explicit authorized approval
 * and supporting procedural/evidence links.
 */

export async function listComplianceRequirements(db: PrismaClient = getDb()) {
  const rows = await db.isoComplianceRequirement.findMany({
    include: {
      responsibleDepartment: { select: { name: true } },
      responsibleUser: { select: { fullName: true } },
      verifiedBy: { select: { fullName: true } },
      evidences: {
        include: {
          submittedBy: { select: { fullName: true } },
          certificate: { select: { originalFilename: true, sha256: true } },
          documentRevision: {
            select: {
              revisionNumber: true,
              status: true,
              document: { select: { docCode: true, title: true } },
            },
          },
        },
        orderBy: { submittedAt: 'desc' },
      },
    },
    orderBy: [{ parentClause: 'asc' }, { clauseNumber: 'asc' }],
  });

  return rows.map((r) => ({
    id: r.id,
    standardId: r.standardId,
    editionYear: r.editionYear,
    clauseNumber: r.clauseNumber,
    parentClause: r.parentClause,
    requirementTitle: r.requirementTitle,
    applicability: r.applicability as IsoApplicabilityMode,
    implementationStatus: r.implementationStatus as IsoComplianceStatus,
    responsibleDepartmentId: r.responsibleDepartmentId,
    responsibleDepartmentName: r.responsibleDepartment?.name ?? null,
    responsibleUserId: r.responsibleUserId,
    responsibleUserName: r.responsibleUser?.fullName ?? null,
    supportingProcedure: r.supportingProcedure,
    relatedRecordsSummary: r.relatedRecordsSummary,
    gapDescription: r.gapDescription,
    correctiveActionRef: r.correctiveActionRef,
    verificationStatus: r.verificationStatus,
    verifiedByName: r.verifiedBy?.fullName ?? null,
    lastReviewedAt: r.lastReviewedAt?.toISOString() ?? null,
    nextReviewDate: dateOnlyToIso(r.nextReviewDate),
    evidences: r.evidences.map((e) => ({
      id: e.id,
      title: e.title,
      evidenceType: e.evidenceType,
      referencePath: e.referencePath,
      certificateId: e.certificateId,
      certificateFilename: e.certificate?.originalFilename ?? null,
      documentRevisionId: e.documentRevisionId,
      documentRef: e.documentRevision
        ? `${e.documentRevision.document.docCode} Rev ${e.documentRevision.revisionNumber} (${e.documentRevision.status})`
        : null,
      submittedByName: e.submittedBy.fullName,
      submittedAt: e.submittedAt.toISOString(),
      notes: e.notes,
    })),
  }));
}

export async function updateComplianceRequirement(
  actor: AuditActor,
  input: {
    id: string;
    applicability?: IsoApplicabilityMode;
    implementationStatus?: IsoComplianceStatus;
    responsibleDepartmentId?: string | null;
    responsibleUserId?: string | null;
    supportingProcedure?: string | null;
    relatedRecordsSummary?: string | null;
    gapDescription?: string | null;
    correctiveActionRef?: string | null;
    nextReviewDate?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<void> {
  const existing = await db.isoComplianceRequirement.findUnique({ where: { id: input.id } });
  if (!existing) throw new AppError('NOT_FOUND');

  if (input.implementationStatus === 'VERIFIED') {
    throw new AppError('FORBIDDEN', [
      { field: 'implementationStatus', issue: 'use_authorized_verify_workflow' },
    ]);
  }

  await db.$transaction(async (tx) => {
    await tx.isoComplianceRequirement.update({
      where: { id: input.id },
      data: {
        ...(input.applicability !== undefined ? { applicability: input.applicability } : {}),
        ...(input.implementationStatus !== undefined
          ? { implementationStatus: input.implementationStatus }
          : {}),
        ...(input.responsibleDepartmentId !== undefined
          ? { responsibleDepartmentId: input.responsibleDepartmentId }
          : {}),
        ...(input.responsibleUserId !== undefined
          ? { responsibleUserId: input.responsibleUserId }
          : {}),
        ...(input.supportingProcedure !== undefined
          ? { supportingProcedure: input.supportingProcedure?.trim() || null }
          : {}),
        ...(input.relatedRecordsSummary !== undefined
          ? { relatedRecordsSummary: input.relatedRecordsSummary?.trim() || null }
          : {}),
        ...(input.gapDescription !== undefined
          ? { gapDescription: input.gapDescription?.trim() || null }
          : {}),
        ...(input.correctiveActionRef !== undefined
          ? { correctiveActionRef: input.correctiveActionRef?.trim() || null }
          : {}),
        ...(input.nextReviewDate !== undefined
          ? { nextReviewDate: input.nextReviewDate ? isoToDateOnly(input.nextReviewDate) : null }
          : {}),
        // Any substantive edit resets verification unless re-verified by authorized approver.
        verificationStatus: 'UNVERIFIED',
        verifiedByUserId: null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'ISO_CLAUSE_UPDATED',
      entityType: 'iso_compliance_requirement',
      entityId: input.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        clauseNumber: existing.clauseNumber,
        oldStatus: existing.implementationStatus,
        newStatus: input.implementationStatus ?? existing.implementationStatus,
      },
    });
  });
}

export async function addComplianceEvidence(
  actor: AuditActor,
  input: {
    requirementId: string;
    title: string;
    evidenceType: string;
    referencePath?: string | null;
    certificateId?: string | null;
    documentRevisionId?: string | null;
    notes?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string }> {
  const req = await db.isoComplianceRequirement.findUnique({ where: { id: input.requirementId } });
  if (!req) throw new AppError('NOT_FOUND');

  if (input.certificateId) {
    const cert = await db.certificate.findFirst({
      where: { id: input.certificateId, deletedAt: null },
    });
    if (!cert)
      throw new AppError('VALIDATION_FAILED', [{ field: 'certificateId', issue: 'not_found' }]);
  }
  if (input.documentRevisionId) {
    const rev = await db.documentRevision.findUnique({ where: { id: input.documentRevisionId } });
    if (!rev) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'documentRevisionId', issue: 'not_found' },
      ]);
    }
  }

  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.isoComplianceEvidence.create({
      data: {
        id,
        requirementId: input.requirementId,
        title: input.title.trim(),
        evidenceType: input.evidenceType.trim(),
        referencePath: input.referencePath?.trim() || null,
        certificateId: input.certificateId ?? null,
        documentRevisionId: input.documentRevisionId ?? null,
        submittedByUserId: actor.id,
        notes: input.notes?.trim() || null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'ISO_EVIDENCE_ATTACHED',
      entityType: 'iso_compliance_requirement',
      entityId: input.requirementId,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { clauseNumber: req.clauseNumber, evidenceId: id, title: input.title.trim() },
    });
  });

  return { id };
}

export async function verifyComplianceRequirement(
  actor: AuditActor,
  id: string,
  input: { approved: boolean; nextReviewDate?: string | null; reviewNotes?: string | null },
  db: PrismaClient = getDb(),
): Promise<void> {
  const existing = await db.isoComplianceRequirement.findUnique({
    where: { id },
    include: { evidences: { select: { id: true } } },
  });
  if (!existing) throw new AppError('NOT_FOUND');

  if (
    input.approved &&
    existing.applicability === 'APPLICABLE' &&
    existing.evidences.length === 0 &&
    !existing.supportingProcedure
  ) {
    throw new AppError('CONFLICT', [
      { field: 'evidences', issue: 'evidence_or_procedure_required_for_verification' },
    ]);
  }

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.isoComplianceRequirement.update({
      where: { id },
      data: {
        implementationStatus: input.approved ? 'VERIFIED' : 'REQUIRES_REVIEW',
        verificationStatus: input.approved ? 'VERIFIED' : 'REJECTED_REQUIRES_REVIEW',
        verifiedByUserId: actor.id,
        lastReviewedAt: now,
        ...(input.nextReviewDate ? { nextReviewDate: isoToDateOnly(input.nextReviewDate) } : {}),
        ...(input.reviewNotes ? { gapDescription: input.reviewNotes.trim() } : {}),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: input.approved ? 'ISO_CLAUSE_VERIFIED' : 'ISO_CLAUSE_REQUIRES_REVIEW',
      entityType: 'iso_compliance_requirement',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { clauseNumber: existing.clauseNumber, approved: input.approved },
    });
  });
}

export async function listImpartialityAndConfidentiality(db: PrismaClient = getDb()) {
  const rows = await db.impartialityRecord.findMany({
    include: { user: { select: { fullName: true, role: { select: { name: true } } } } },
    orderBy: { acknowledgedAt: 'desc' },
    take: 100,
  });
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    userName: r.user.fullName,
    userRole: r.user.role.name,
    recordType: r.recordType,
    riskDescription: r.riskDescription,
    conflictDeclared: r.conflictDeclared,
    conflictDetails: r.conflictDetails,
    confidentialitySigned: r.confidentialitySigned,
    acknowledgedAt: r.acknowledgedAt.toISOString(),
    nextReviewDate: dateOnlyToIso(r.nextReviewDate),
  }));
}

export async function createImpartialityRecord(
  actor: AuditActor,
  input: {
    recordType: 'CONFLICT_DECLARATION' | 'CONFIDENTIALITY_ACK' | 'IMPARTIALITY_RISK_REVIEW';
    riskDescription?: string | null;
    conflictDeclared: boolean;
    conflictDetails?: string | null;
    confidentialitySigned: boolean;
    nextReviewDate?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string }> {
  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.impartialityRecord.create({
      data: {
        id,
        userId: actor.id,
        recordType: input.recordType,
        riskDescription: input.riskDescription?.trim() || null,
        conflictDeclared: input.conflictDeclared,
        conflictDetails: input.conflictDetails?.trim() || null,
        confidentialitySigned: input.confidentialitySigned,
        nextReviewDate: input.nextReviewDate ? isoToDateOnly(input.nextReviewDate) : null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'IMPARTIALITY_RECORD_LOGGED',
      entityType: 'impartiality_record',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { recordType: input.recordType, conflictDeclared: input.conflictDeclared },
    });
  });
  return { id };
}

export async function getLaboratoryProfile(db: PrismaClient = getDb()) {
  const lab = await db.laboratory.findFirst({
    include: { directorUser: { select: { fullName: true } } },
    orderBy: { createdAt: 'asc' },
  });
  if (!lab) return null;
  return {
    id: lab.id,
    code: lab.code,
    name: lab.name,
    accreditationBody: lab.accreditationBody,
    accreditationNumber: lab.accreditationNumber,
    activityScopeSummary: lab.activityScopeSummary,
    directorUserId: lab.directorUserId,
    directorName: lab.directorUser?.fullName ?? null,
    isAccreditedLab: lab.isAccreditedLab,
    orgChartSummary: lab.orgChartSummary,
    updatedAt: lab.updatedAt.toISOString(),
  };
}

export async function updateLaboratoryProfile(
  actor: AuditActor,
  input: {
    name?: string;
    accreditationBody?: string | null;
    accreditationNumber?: string | null;
    activityScopeSummary?: string;
    directorUserId?: string | null;
    isAccreditedLab?: boolean;
    orgChartSummary?: string | null;
  },
  db: PrismaClient = getDb(),
) {
  const lab = await db.laboratory.findFirst({ orderBy: { createdAt: 'asc' } });
  if (!lab) throw new AppError('NOT_FOUND');

  await db.$transaction(async (tx) => {
    await tx.laboratory.update({
      where: { id: lab.id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.accreditationBody !== undefined
          ? { accreditationBody: input.accreditationBody?.trim() || null }
          : {}),
        ...(input.accreditationNumber !== undefined
          ? { accreditationNumber: input.accreditationNumber?.trim() || null }
          : {}),
        ...(input.activityScopeSummary !== undefined
          ? { activityScopeSummary: input.activityScopeSummary.trim() }
          : {}),
        ...(input.directorUserId !== undefined ? { directorUserId: input.directorUserId } : {}),
        ...(input.isAccreditedLab !== undefined ? { isAccreditedLab: input.isAccreditedLab } : {}),
        ...(input.orgChartSummary !== undefined
          ? { orgChartSummary: input.orgChartSummary?.trim() || null }
          : {}),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'LABORATORY_PROFILE_UPDATED',
      entityType: 'laboratory',
      entityId: lab.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });
  });

  return getLaboratoryProfile(db);
}
