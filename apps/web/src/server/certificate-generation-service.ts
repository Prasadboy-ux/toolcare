import { createHash, randomBytes } from 'node:crypto';
import { newUuidV7, type DecisionRuleCode } from '@toolcare/domain';
import type { Prisma, PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { assertApprovalPolicy } from './approval-policy-service';
import {
  assertEquipmentScope,
  equipmentScopeWhere,
  scopeFromActor,
  type ActorAccessScope,
} from './authorization';
import { uploadCertificate } from './certificates-service';
import { getLatestConformityEvaluation } from './conformity-service';
import { getDb } from './db';
import { dateOnlyToIso } from './equipment-service';
import type { AuditActor } from './master-data-service';
import { renderPdfDocument, type PdfLine } from './pdf';
import { AppError } from './route-guard';
import { getStorageAdapter, type StorageAdapter } from './storage';
import { assertTraceabilityForApproval } from './traceability-service';

/**
 * F-014: controlled ISO/IEC 17025:2017 clause 7.8 calibration certificate generation.
 * Certificates are rendered as real PDF documents from frozen technical snapshots of approved
 * calibration records, with independent review/approval/issuance and controlled reissue.
 * Issued snapshots are DB-immutable; no certificate text is invented by the system.
 */

export interface CertificateSnapshot {
  readonly documentTitle: string;
  readonly certificateNumber: string;
  readonly revision: number;
  readonly laboratory: {
    readonly name: string;
  };
  readonly customer: {
    readonly companyName: string;
    readonly departmentName: string | null;
  };
  readonly equipment: {
    readonly equipmentCode: string;
    readonly name: string;
    readonly manufacturer: string | null;
    readonly model: string | null;
    readonly serialNumber: string | null;
    readonly measurementRange: string | null;
    readonly resolution: string | null;
    readonly accuracySpec: string | null;
    readonly locationName: string | null;
  };
  readonly calibration: {
    readonly calibrationDate: string;
    readonly issueDate: string | null;
    readonly performedByType: string;
    readonly performedByName: string;
    readonly procedureCode: string | null;
    readonly procedureRevision: string | null;
    readonly procedureTitle: string | null;
    readonly calibrationStandard: string | null;
    readonly asFoundNotes: string | null;
    readonly asLeftNotes: string | null;
    readonly temperatureC: number | null;
    readonly humidityPct: number | null;
  };
  readonly results: readonly {
    readonly pointLabel: string;
    readonly nominalValue: number;
    readonly measuredValue: number;
    readonly measurementError: number;
    readonly unit: string;
    readonly toleranceMin: number | null;
    readonly toleranceMax: number | null;
    readonly expandedUncertainty: number | null;
  }[];
  readonly uncertainty: {
    readonly summary: string | null;
    readonly expandedUncertainty: number | null;
    readonly unit: string | null;
    readonly coverageFactorK: number | null;
    readonly coverageProbabilityPct: number | null;
    readonly budgetCode: string | null;
  } | null;
  readonly traceability: {
    readonly status: string | null;
    readonly providerName: string | null;
    readonly accreditationNumber: string | null;
    readonly referenceStandards: readonly {
      readonly standardCode: string;
      readonly calibrationCertNumber: string | null;
      readonly expiresOn: string | null;
      readonly nmiTraceabilityRef: string | null;
    }[];
    readonly siEvidenceRef: string | null;
    readonly issues: readonly {
      readonly code: string;
      readonly severity: string;
      readonly message: string;
    }[];
  };
  readonly conformity: {
    readonly statementOfConformityIncluded: boolean;
    readonly decisionRule: DecisionRuleCode | null;
    readonly outcome: string | null;
    readonly statement: string;
    readonly rationale: string | null;
    readonly evaluatedByName: string | null;
  };
  readonly approval: {
    readonly preparedByName: string | null;
    readonly reviewedByName: string | null;
    readonly approvedByName: string | null;
    readonly issuedByName: string | null;
    readonly approvedAt: string | null;
    readonly issuedAt: string | null;
  };
}

export type GeneratedCertificateStatus =
  'DRAFT' | 'REVIEWED' | 'APPROVED' | 'ISSUED' | 'WITHDRAWN' | 'SUPERSEDED';

export interface GeneratedCertificateDto {
  readonly id: string;
  readonly certificateNumber: string;
  readonly calibrationRecordId: string;
  readonly equipmentId: string;
  readonly revision: number;
  readonly status: GeneratedCertificateStatus;
  readonly snapshot: CertificateSnapshot;
  readonly snapshotSha256: string;
  readonly pdfCertificateId: string;
  readonly pdfFilename: string;
  readonly pdfSha256: string;
  readonly preparedByName: string;
  readonly reviewedByName: string | null;
  readonly reviewNotes: string | null;
  readonly approvedByName: string | null;
  readonly approvalNotes: string | null;
  readonly issuedByName: string | null;
  readonly issuedAt: string | null;
  readonly withdrawnAt: string | null;
  readonly withdrawalReason: string | null;
  readonly supersedesCertificateId: string | null;
  readonly reissueReason: string | null;
  readonly createdAt: string;
}

const CERT_INCLUDE = {
  pdfCertificate: { select: { originalFilename: true, sha256: true, deletedAt: true } },
  preparedBy: { select: { fullName: true } },
  reviewedBy: { select: { fullName: true } },
  approvedBy: { select: { fullName: true } },
  issuedBy: { select: { fullName: true } },
} satisfies Prisma.CalibrationCertificateInclude;

const APPROVED_STAGES = new Set(['APPROVED', 'RELEASED', 'HISTORY_UPDATED', 'NEXT_SCHEDULED']);

function toDto(
  row: Prisma.CalibrationCertificateGetPayload<{ include: typeof CERT_INCLUDE }>,
): GeneratedCertificateDto {
  return {
    id: row.id,
    certificateNumber: row.certificateNumber,
    calibrationRecordId: row.calibrationRecordId,
    equipmentId: row.equipmentId,
    revision: row.revision,
    status: row.status as GeneratedCertificateStatus,
    snapshot: row.snapshot as unknown as CertificateSnapshot,
    snapshotSha256: row.snapshotSha256,
    pdfCertificateId: row.pdfCertificateId,
    pdfFilename: row.pdfCertificate.deletedAt
      ? 'Certificate withdrawn'
      : row.pdfCertificate.originalFilename,
    pdfSha256: row.pdfCertificate.sha256,
    preparedByName: row.preparedBy.fullName,
    reviewedByName: row.reviewedBy?.fullName ?? null,
    reviewNotes: row.reviewNotes,
    approvedByName: row.approvedBy?.fullName ?? null,
    approvalNotes: row.approvalNotes,
    issuedByName: row.issuedBy?.fullName ?? null,
    issuedAt: row.issuedAt?.toISOString() ?? null,
    withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
    withdrawalReason: row.withdrawalReason,
    supersedesCertificateId: row.supersedesCertificateId,
    reissueReason: row.reissueReason,
    createdAt: row.createdAt.toISOString(),
  };
}

function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeJsonValue(item));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        out[key] = canonicalizeJsonValue(entry);
      }
    }
    return out;
  }
  return value;
}

export function canonicalSnapshotSha256(snapshot: CertificateSnapshot): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalizeJsonValue(snapshot)))
    .digest('hex');
}

export function renderCertificatePdf(snapshot: CertificateSnapshot): Buffer {
  const lines: PdfLine[] = [
    { text: 'CALIBRATION CERTIFICATE', bold: true, size: 16 },
    {
      text: `Certificate No: ${snapshot.certificateNumber}   Revision: ${snapshot.revision}`,
      bold: true,
      size: 10,
    },
    { text: `Issued by: ${snapshot.laboratory.name}`, gapBefore: 6 },
    {
      text: `Customer / Department: ${snapshot.customer.companyName}${snapshot.customer.departmentName ? ` / ${snapshot.customer.departmentName}` : ''}`,
      gapBefore: 6,
    },
    { text: 'EQUIPMENT IDENTIFICATION', bold: true, size: 11, gapBefore: 12 },
    { text: `Equipment Code: ${snapshot.equipment.equipmentCode}` },
    { text: `Description: ${snapshot.equipment.name}` },
    {
      text: `Manufacturer / Model: ${snapshot.equipment.manufacturer ?? 'Not recorded'} / ${snapshot.equipment.model ?? 'Not recorded'}`,
    },
    { text: `Serial Number: ${snapshot.equipment.serialNumber ?? 'Not recorded'}` },
    {
      text: `Measurement Range: ${snapshot.equipment.measurementRange ?? 'Not recorded'}   Resolution: ${snapshot.equipment.resolution ?? 'Not recorded'}`,
    },
    { text: `Location: ${snapshot.equipment.locationName ?? 'Not recorded'}` },
    { text: 'CALIBRATION DETAILS', bold: true, size: 11, gapBefore: 12 },
    { text: `Calibration Date: ${snapshot.calibration.calibrationDate}` },
    {
      text: `Issue Date: ${snapshot.calibration.issueDate ?? 'Not yet issued (draft/review/approval)'}`,
    },
    {
      text: `Performed By: ${snapshot.calibration.performedByName} (${snapshot.calibration.performedByType})`,
    },
    {
      text: `Procedure / Revision: ${snapshot.calibration.procedureCode ?? 'Not recorded'} / ${snapshot.calibration.procedureRevision ?? 'Not recorded'}`,
    },
    { text: `Calibration Standard: ${snapshot.calibration.calibrationStandard ?? 'Not recorded'}` },
    {
      text: `Environmental Conditions: ${snapshot.calibration.temperatureC !== null ? `${snapshot.calibration.temperatureC} deg C` : 'not recorded'}; ${snapshot.calibration.humidityPct !== null ? `${snapshot.calibration.humidityPct}% RH` : 'not recorded'}`,
    },
    { text: `As Found: ${snapshot.calibration.asFoundNotes ?? 'Not recorded'}` },
    { text: `As Left: ${snapshot.calibration.asLeftNotes ?? 'Not recorded'}` },
    { text: 'MEASUREMENT RESULTS', bold: true, size: 11, gapBefore: 12 },
  ];
  if (snapshot.results.length === 0) {
    lines.push({
      text: 'No individual measurement observations are recorded for this calibration.',
    });
  } else {
    for (const r of snapshot.results) {
      const limits =
        r.toleranceMin !== null && r.toleranceMax !== null
          ? ` [limits ${r.toleranceMin} .. ${r.toleranceMax}]`
          : '';
      const u = r.expandedUncertainty !== null ? ` U=${r.expandedUncertainty}` : '';
      lines.push({
        text: `${r.pointLabel}: nominal ${r.nominalValue}, measured ${r.measuredValue}, error ${r.measurementError} ${r.unit}${u}${limits}`,
      });
    }
  }
  lines.push(
    { text: 'MEASUREMENT UNCERTAINTY', bold: true, size: 11, gapBefore: 12 },
    {
      text: snapshot.uncertainty
        ? `Expanded uncertainty U = ${snapshot.uncertainty.expandedUncertainty ?? 'not recorded'} ${snapshot.uncertainty.unit ?? ''} (coverage factor k=${snapshot.uncertainty.coverageFactorK ?? 'not recorded'}; confidence=${snapshot.uncertainty.coverageProbabilityPct !== null ? `${snapshot.uncertainty.coverageProbabilityPct}%` : 'not recorded'}${snapshot.uncertainty.budgetCode ? `; budget ${snapshot.uncertainty.budgetCode}` : ''}). ${snapshot.uncertainty.summary ?? ''}`
        : 'Expanded uncertainty is not recorded for this calibration.',
    },
    { text: 'METROLOGICAL TRACEABILITY', bold: true, size: 11, gapBefore: 12 },
    { text: `Traceability Status: ${snapshot.traceability.status ?? 'NOT RECORDED'}` },
    {
      text: `Provider: ${snapshot.traceability.providerName ?? 'Not recorded'} (Accreditation: ${snapshot.traceability.accreditationNumber ?? 'Not recorded'})`,
    },
    { text: `SI / NMI Evidence: ${snapshot.traceability.siEvidenceRef ?? 'Not recorded'}` },
  );
  for (const ref of snapshot.traceability.referenceStandards) {
    lines.push({
      text: `Reference Standard: ${ref.standardCode}; Cert: ${ref.calibrationCertNumber ?? 'Not recorded'}; Valid until: ${ref.expiresOn ?? 'Not recorded'}; NMI: ${ref.nmiTraceabilityRef ?? 'Not recorded'}`,
    });
  }
  lines.push(
    { text: 'STATEMENT OF CONFORMITY (ILAC G8)', bold: true, size: 11, gapBefore: 12 },
    { text: snapshot.conformity.statement },
  );
  if (snapshot.conformity.rationale) {
    lines.push({ text: `Decision Rationale: ${snapshot.conformity.rationale}` });
  }
  if (snapshot.conformity.decisionRule) {
    lines.push({
      text: `Decision Rule: ${snapshot.conformity.decisionRule}; Evaluated by: ${snapshot.conformity.evaluatedByName ?? 'Not recorded'}`,
    });
  }
  lines.push(
    { text: 'AUTHORIZATION', bold: true, size: 11, gapBefore: 12 },
    { text: `Prepared by: ${snapshot.approval.preparedByName ?? 'Pending'}` },
    { text: `Technically reviewed by: ${snapshot.approval.reviewedByName ?? 'Pending'}` },
    {
      text: `Approved by: ${snapshot.approval.approvedByName ?? 'Pending'} (${snapshot.approval.approvedAt ?? 'Pending'})`,
    },
    {
      text: `Issued by: ${snapshot.approval.issuedByName ?? 'Pending'} (${snapshot.approval.issuedAt ?? 'Pending'})`,
    },
    {
      text: 'This certificate is controlled. Any alteration of an issued certificate requires formal withdrawal and reissue.',
      gapBefore: 10,
      size: 8,
    },
  );
  return renderPdfDocument({
    title: `Calibration Certificate ${snapshot.certificateNumber}`,
    producer: snapshot.laboratory.name,
    lines,
    creationDate: snapshot.approval.issuedAt ?? snapshot.calibration.calibrationDate,
  });
}

async function buildSnapshot(
  calibrationRecordId: string,
  certificateNumber: string,
  revision: number,
  includeConformityStatement: boolean,
  db: PrismaClient,
): Promise<CertificateSnapshot> {
  const cal = await db.calibrationRecord.findUniqueOrThrow({
    where: { id: calibrationRecordId },
    include: {
      equipment: {
        include: {
          department: { select: { name: true } },
          location: { select: { name: true } },
        },
      },
      calibrationProvider: true,
      procedureDoc: { include: { revisions: { orderBy: { revisionNumber: 'desc' }, take: 1 } } },
      calibrationRequest: { select: { currentStage: true } },
      traceabilityLinks: {
        include: {
          provider: true,
          certificate: { select: { originalFilename: true, deletedAt: true } },
          referenceStandard: true,
        },
      },
      observations: { orderBy: [{ pointLabel: 'asc' }] },
      linkedBudget: true,
    },
  });
  const isSuperseded = await db.calibrationRecord.findFirst({
    where: { supersedesRecordId: cal.id },
    select: { id: true },
  });
  if (isSuperseded) {
    throw new AppError('CONFLICT', [{ field: 'calibrationRecordId', issue: 'record_superseded' }]);
  }
  if (cal.calibrationRequest && !APPROVED_STAGES.has(cal.calibrationRequest.currentStage)) {
    throw new AppError('CONFLICT', [
      { field: 'calibrationRequest', issue: 'calibration_not_approved_for_certificate' },
    ]);
  }
  const companySettings = await db.companySettings.findUnique({ where: { id: 1 } });
  const conformity = includeConformityStatement
    ? await getLatestConformityEvaluation(cal.id, db)
    : null;
  if (includeConformityStatement && !conformity) {
    throw new AppError('VALIDATION_FAILED', [
      {
        field: 'includeConformityStatement',
        issue: 'no_evaluated_decision_rule_for_calibration_record',
      },
    ]);
  }

  const traceabilityIssues = cal.traceabilityLinks.flatMap((link) =>
    Array.isArray(link.verificationWarnings)
      ? (link.verificationWarnings as { code?: string; severity?: string; message?: string }[]).map(
          (w) => ({
            code: String(w.code ?? 'UNKNOWN'),
            severity: String(w.severity ?? 'WARNING'),
            message: String(w.message ?? ''),
          }),
        )
      : [],
  );
  const worstTraceabilityStatus = cal.traceabilityLinks.some(
    (l) => l.verificationStatus === 'INVALID',
  )
    ? 'INVALID'
    : cal.traceabilityLinks.some((l) => l.verificationStatus === 'MISSING')
      ? 'MISSING'
      : cal.traceabilityLinks.some((l) => l.verificationStatus === 'WARNING')
        ? 'WARNING'
        : cal.traceabilityLinks.length > 0 &&
            cal.traceabilityLinks.every((l) => l.verificationStatus === 'VERIFIED')
          ? 'VERIFIED'
          : 'PENDING';

  const uncertaintyBudget = cal.linkedBudget ?? null;
  const traceabilityProvider =
    cal.traceabilityLinks.find((l) => l.provider)?.provider ?? cal.calibrationProvider;
  const referenceStandards = cal.traceabilityLinks
    .map((l) => l.referenceStandard)
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => ({
      standardCode: r.standardCode,
      calibrationCertNumber: r.calibrationCertNumber,
      expiresOn: dateOnlyToIso(r.expiresOn),
      nmiTraceabilityRef: r.nmiTraceabilityRef,
    }));

  return {
    documentTitle: 'CALIBRATION CERTIFICATE',
    certificateNumber,
    revision,
    laboratory: { name: companySettings?.companyName ?? 'ToolCare Laboratory' },
    customer: {
      companyName: companySettings?.companyName ?? 'ToolCare Laboratory',
      departmentName: cal.equipment.department.name,
    },
    equipment: {
      equipmentCode: cal.equipment.equipmentCode,
      name: cal.equipment.name,
      manufacturer: cal.equipment.manufacturer,
      model: cal.equipment.model,
      serialNumber: cal.equipment.serialNumber,
      measurementRange: cal.equipment.measurementRange,
      resolution: cal.equipment.resolution,
      accuracySpec: cal.equipment.accuracySpec,
      locationName: cal.equipment.location.name,
    },
    calibration: {
      calibrationDate: dateOnlyToIso(cal.performedOn)!,
      issueDate: null,
      performedByType: cal.performedByType,
      performedByName: cal.performedByName,
      procedureCode: cal.procedureDoc?.docCode ?? null,
      procedureRevision: cal.procedureDoc?.revisions[0]
        ? `Rev ${cal.procedureDoc.revisions[0].revisionNumber}`
        : null,
      procedureTitle: cal.procedureDoc?.title ?? null,
      calibrationStandard: cal.calibrationStandard,
      asFoundNotes: cal.asFoundNotes,
      asLeftNotes: cal.asLeftNotes,
      temperatureC: cal.temperatureC !== null ? Number(cal.temperatureC) : null,
      humidityPct: cal.humidityPct !== null ? Number(cal.humidityPct) : null,
    },
    results: cal.observations.map((o) => ({
      pointLabel: o.pointLabel,
      nominalValue: o.nominalValue,
      measuredValue: o.measuredValue,
      measurementError: Number((o.measuredValue - o.nominalValue).toFixed(8)),
      unit: o.unit,
      toleranceMin: o.toleranceMin,
      toleranceMax: o.toleranceMax,
      expandedUncertainty: o.expandedUncertainty,
    })),
    uncertainty: {
      summary: cal.uncertaintySummary,
      expandedUncertainty: uncertaintyBudget
        ? Number(uncertaintyBudget.expandedUncertainty)
        : (cal.observations.find((o) => o.expandedUncertainty !== null)?.expandedUncertainty ??
          null),
      unit: uncertaintyBudget?.unit ?? cal.observations[0]?.unit ?? null,
      coverageFactorK: uncertaintyBudget ? Number(uncertaintyBudget.coverageFactorK) : null,
      coverageProbabilityPct: uncertaintyBudget
        ? Number(uncertaintyBudget.coverageProbabilityPct)
        : null,
      budgetCode: uncertaintyBudget?.budgetCode ?? null,
    },
    traceability: {
      status: worstTraceabilityStatus,
      providerName: traceabilityProvider?.name ?? null,
      accreditationNumber: traceabilityProvider?.accreditationNumber ?? null,
      referenceStandards,
      siEvidenceRef: cal.traceabilityLinks.find((l) => l.siEvidenceRef)?.siEvidenceRef ?? null,
      issues: traceabilityIssues,
    },
    conformity: {
      statementOfConformityIncluded: includeConformityStatement,
      decisionRule: conformity ? (conformity.decisionRule as DecisionRuleCode) : null,
      outcome: conformity?.outcome ?? null,
      statement:
        conformity?.statement ??
        'No statement of conformity is issued. The interpretation of results against customer requirements remains the responsibility of the customer.',
      rationale: conformity?.rationale ?? null,
      evaluatedByName: conformity?.evaluatedByName ?? null,
    },
    approval: {
      preparedByName: null,
      reviewedByName: null,
      approvedByName: null,
      issuedByName: null,
      approvedAt: null,
      issuedAt: null,
    },
  };
}

async function generateCertificatePdf(
  actor: AuditActor,
  snapshot: CertificateSnapshot,
  equipmentId: string,
  options: { db?: PrismaClient; storage?: StorageAdapter },
): Promise<{ pdfCertificateId: string; sha256: string }> {
  const pdfBytes = renderCertificatePdf(snapshot);
  const filename = `${snapshot.certificateNumber.replace(/[^a-zA-Z0-9._-]/g, '_')}_r${snapshot.revision}.pdf`;
  const uploaded = await uploadCertificate(
    actor,
    {
      rawFilename: filename,
      bytes: pdfBytes,
      declaredMimeType: 'application/pdf',
      equipmentId,
    },
    options,
  );
  return { pdfCertificateId: uploaded.certificate.id, sha256: uploaded.certificate.sha256 };
}

export async function listGeneratedCertificates(
  params: { calibrationRecordId?: string; equipmentId?: string; scope?: ActorAccessScope } = {},
  db: PrismaClient = getDb(),
): Promise<GeneratedCertificateDto[]> {
  if (params.equipmentId && params.scope?.kind === 'DEPARTMENT') {
    const eq = await db.equipment.findFirst({
      where: { id: params.equipmentId, deletedAt: null },
      select: { departmentId: true, ownerUserId: true, custodianUserId: true },
    });
    if (eq) assertEquipmentScope(params.scope, eq);
  }
  const eqScope = equipmentScopeWhere(params.scope);
  const rows = await db.calibrationCertificate.findMany({
    where: {
      ...(params.calibrationRecordId ? { calibrationRecordId: params.calibrationRecordId } : {}),
      ...(params.equipmentId ? { equipmentId: params.equipmentId } : {}),
      ...(eqScope ? { equipment: eqScope } : {}),
    },
    include: CERT_INCLUDE,
    orderBy: [{ createdAt: 'desc' }],
    take: 100,
  });
  return rows.map(toDto);
}

export async function getGeneratedCertificateById(
  id: string,
  db: PrismaClient = getDb(),
  scope?: ActorAccessScope,
): Promise<GeneratedCertificateDto> {
  const row = await db.calibrationCertificate.findUnique({ where: { id }, include: CERT_INCLUDE });
  if (!row) throw new AppError('NOT_FOUND');
  if (scope?.kind === 'DEPARTMENT') {
    const eq = await db.equipment.findUnique({
      where: { id: row.equipmentId },
      select: { departmentId: true, ownerUserId: true, custodianUserId: true },
    });
    if (eq) assertEquipmentScope(scope, eq);
  }
  return toDto(row);
}

export interface GeneratedCertificateIntegrityReport {
  readonly id: string;
  readonly certificateNumber: string;
  readonly revision: number;
  readonly status: string;
  readonly snapshotIntegrityValid: boolean;
  readonly pdfIntegrityValid: boolean;
  readonly computedSnapshotSha256: string;
  readonly storedSnapshotSha256: string;
  readonly storedPdfSha256: string | null;
}

export async function verifyGeneratedCertificateIntegrity(
  id: string,
  options: { db?: PrismaClient; storage?: StorageAdapter } = {},
): Promise<GeneratedCertificateIntegrityReport> {
  const db = options.db ?? getDb();
  const storage = options.storage ?? getStorageAdapter();
  const row = await db.calibrationCertificate.findUnique({
    where: { id },
    include: { pdfCertificate: { select: { storageKey: true, sha256: true } } },
  });
  if (!row) throw new AppError('NOT_FOUND');

  const computedSnapshotSha256 = canonicalSnapshotSha256(
    row.snapshot as unknown as CertificateSnapshot,
  );
  const snapshotIntegrityValid = computedSnapshotSha256 === row.snapshotSha256;

  let pdfIntegrityValid = false;
  if (row.pdfCertificate?.storageKey) {
    try {
      const pdfBytes = await storage.get(row.pdfCertificate.storageKey);
      const actualPdfSha256 = createHash('sha256').update(pdfBytes).digest('hex');
      pdfIntegrityValid = actualPdfSha256 === row.pdfCertificate.sha256;
    } catch {
      pdfIntegrityValid = false;
    }
  }

  return {
    id: row.id,
    certificateNumber: row.certificateNumber,
    revision: row.revision,
    status: row.status,
    snapshotIntegrityValid,
    pdfIntegrityValid,
    computedSnapshotSha256,
    storedSnapshotSha256: row.snapshotSha256,
    storedPdfSha256: row.pdfCertificate?.sha256 ?? null,
  };
}

async function getLatestRevision(
  calibrationRecordId: string,
  certificateNumber: string,
  db: PrismaClient,
): Promise<number> {
  const latest = await db.calibrationCertificate.findFirst({
    where: { calibrationRecordId, certificateNumber },
    orderBy: { revision: 'desc' },
    select: { revision: true },
  });
  return (latest?.revision ?? 0) + 1;
}

export async function createCertificateDraft(
  actor: AuditActor,
  calibrationRecordId: string,
  input: {
    certificateNumber?: string | null;
    includeConformityStatement?: boolean;
    supersedesCertificateId?: string | null;
    reissueReason?: string | null;
  } = {},
  options: { db?: PrismaClient; storage?: StorageAdapter } = {},
): Promise<GeneratedCertificateDto> {
  const db = options.db ?? getDb();
  const cal = await db.calibrationRecord.findUnique({
    where: { id: calibrationRecordId },
    select: {
      id: true,
      equipmentId: true,
      performedOn: true,
      equipment: {
        select: {
          equipmentCode: true,
          departmentId: true,
          ownerUserId: true,
          custodianUserId: true,
        },
      },
    },
  });
  if (!cal) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), cal.equipment);

  let supersedes: { id: string; certificateNumber: string; status: string } | null = null;
  if (input.supersedesCertificateId) {
    const existing = await db.calibrationCertificate.findUnique({
      where: { id: input.supersedesCertificateId },
      select: { id: true, certificateNumber: true, status: true, calibrationRecordId: true },
    });
    if (
      !existing ||
      existing.calibrationRecordId !== calibrationRecordId ||
      !['ISSUED', 'WITHDRAWN'].includes(existing.status)
    ) {
      throw new AppError('VALIDATION_FAILED', [
        {
          field: 'supersedesCertificateId',
          issue: 'must_reference_issued_or_withdrawn_certificate_for_same_record',
        },
      ]);
    }
    if (!input.reissueReason?.trim()) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'reissueReason', issue: 'required_for_controlled_reissue' },
      ]);
    }
    supersedes = existing;
  }

  const certificateNumber =
    input.certificateNumber?.trim() ||
    supersedes?.certificateNumber ||
    `TC-CAL-${cal.equipment.equipmentCode.replace(/[^a-zA-Z0-9]/g, '')}-${dateOnlyToIso(cal.performedOn)?.replace(/-/g, '') ?? 'UNDATED'}-${randomBytes(3).toString('hex').toUpperCase()}`;

  const conflict = await db.calibrationCertificate.findFirst({
    where: {
      certificateNumber,
      status: { notIn: ['SUPERSEDED', 'WITHDRAWN'] },
      ...(supersedes ? { id: { not: supersedes.id } } : {}),
    },
    select: { id: true },
  });
  if (conflict) {
    throw new AppError('CONFLICT', [{ field: 'certificateNumber', issue: 'already_exists' }]);
  }

  const revision = await getLatestRevision(calibrationRecordId, certificateNumber, db);
  await assertTraceabilityForApproval(actor, calibrationRecordId, input.reissueReason, db);
  const snapshot = await buildSnapshot(
    calibrationRecordId,
    certificateNumber,
    revision,
    input.includeConformityStatement ?? true,
    db,
  );
  const snapshotSha256 = canonicalSnapshotSha256(snapshot);
  const { pdfCertificateId } = await generateCertificatePdf(
    actor,
    snapshot,
    cal.equipmentId,
    options,
  );

  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    if (supersedes && supersedes.status === 'ISSUED') {
      await tx.calibrationCertificate.update({
        where: { id: supersedes.id },
        data: { status: 'SUPERSEDED' },
      });
    }
    await tx.calibrationCertificate.create({
      data: {
        id,
        certificateNumber,
        calibrationRecordId,
        equipmentId: cal.equipmentId,
        revision,
        status: 'DRAFT',
        snapshot: snapshot as unknown as Prisma.InputJsonObject,
        snapshotSha256,
        pdfCertificateId,
        preparedByUserId: actor.id,
        supersedesCertificateId: supersedes?.id ?? null,
        reissueReason: input.reissueReason?.trim() || null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: supersedes ? 'CALIBRATION_CERTIFICATE_REISSUED' : 'CALIBRATION_CERTIFICATE_DRAFTED',
      entityType: 'calibration_certificate',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        certificateNumber,
        revision,
        calibrationRecordId,
        snapshotSha256,
        supersedesCertificateId: supersedes?.id ?? null,
        reissueReason: input.reissueReason?.trim() || null,
      },
    });
  });

  return getGeneratedCertificateById(id, db);
}

async function assertSnapshotFresh(
  cert: {
    calibrationRecordId: string;
    certificateNumber: string;
    revision: number;
    snapshot: Prisma.JsonValue;
    snapshotSha256: string;
  },
  db: PrismaClient,
): Promise<void> {
  const currentSnapshot = await buildSnapshot(
    cert.calibrationRecordId,
    cert.certificateNumber,
    cert.revision,
    (cert.snapshot as unknown as CertificateSnapshot).conformity.statementOfConformityIncluded,
    db,
  );
  const currentHash = canonicalSnapshotSha256(currentSnapshot);
  if (currentHash !== cert.snapshotSha256) {
    throw new AppError('CONFLICT', [
      {
        field: 'snapshot',
        issue: 'certificate_no_longer_matches_approved_calibration_record_create_new_draft',
      },
    ]);
  }
}

export async function reviewCertificateDraft(
  actor: AuditActor,
  id: string,
  input: { notes?: string | null } = {},
  db: PrismaClient = getDb(),
): Promise<GeneratedCertificateDto> {
  const cert = await db.calibrationCertificate.findUnique({
    where: { id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!cert) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), cert.equipment);
  if (cert.status !== 'DRAFT') {
    throw new AppError('CONFLICT', [{ field: 'status', issue: 'must_be_draft' }]);
  }
  if (actor.id === cert.preparedByUserId) {
    throw new AppError('FORBIDDEN', [
      { field: 'reviewer', issue: 'must_be_independent_of_preparer' },
    ]);
  }
  await assertApprovalPolicy(actor.id, 'TECHNICAL_REVIEW', db);
  const gate = await assertTraceabilityForApproval(
    actor,
    cert.calibrationRecordId,
    input.notes,
    db,
  );
  await assertSnapshotFresh(cert, db);

  await db.$transaction(async (tx) => {
    await tx.calibrationCertificate.update({
      where: { id },
      data: {
        status: 'REVIEWED',
        reviewedByUserId: actor.id,
        reviewNotes: input.notes?.trim() || null,
        reviewedAt: new Date(),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CALIBRATION_CERTIFICATE_REVIEWED',
      entityType: 'calibration_certificate',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        certificateNumber: cert.certificateNumber,
        snapshotSha256: cert.snapshotSha256,
        traceabilityEvaluation: gate.snapshot,
      },
    });
  });
  return getGeneratedCertificateById(id, db);
}

export async function approveCertificateDraft(
  actor: AuditActor,
  id: string,
  input: { notes?: string | null } = {},
  db: PrismaClient = getDb(),
): Promise<GeneratedCertificateDto> {
  const cert = await db.calibrationCertificate.findUnique({
    where: { id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!cert) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), cert.equipment);
  if (cert.status !== 'REVIEWED') {
    throw new AppError('CONFLICT', [{ field: 'status', issue: 'must_be_reviewed' }]);
  }
  if (actor.id === cert.preparedByUserId || actor.id === cert.reviewedByUserId) {
    throw new AppError('FORBIDDEN', [
      { field: 'approval', issue: 'must_be_independent_of_preparer_and_reviewer' },
    ]);
  }
  await assertApprovalPolicy(actor.id, 'CERTIFICATE_APPROVAL', db);
  const gate = await assertTraceabilityForApproval(
    actor,
    cert.calibrationRecordId,
    input.notes,
    db,
  );
  await assertSnapshotFresh(cert, db);

  await db.$transaction(async (tx) => {
    await tx.calibrationCertificate.update({
      where: { id },
      data: {
        status: 'APPROVED',
        approvedByUserId: actor.id,
        approvalNotes: input.notes?.trim() || null,
        approvedAt: new Date(),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CALIBRATION_CERTIFICATE_APPROVED',
      entityType: 'calibration_certificate',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        certificateNumber: cert.certificateNumber,
        snapshotSha256: cert.snapshotSha256,
        traceabilityEvaluation: gate.snapshot,
      },
    });
  });
  return getGeneratedCertificateById(id, db);
}

export async function issueCertificate(
  actor: AuditActor,
  id: string,
  db: PrismaClient = getDb(),
): Promise<GeneratedCertificateDto> {
  const cert = await db.calibrationCertificate.findUnique({
    where: { id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!cert) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), cert.equipment);
  if (cert.status !== 'APPROVED') {
    throw new AppError('CONFLICT', [{ field: 'status', issue: 'must_be_approved' }]);
  }
  if (
    actor.id === cert.preparedByUserId ||
    actor.id === cert.reviewedByUserId ||
    actor.id === cert.approvedByUserId
  ) {
    throw new AppError('FORBIDDEN', [
      { field: 'issuer', issue: 'must_be_independent_of_preparer_reviewer_and_approver' },
    ]);
  }
  await assertApprovalPolicy(actor.id, 'RELEASE', db);
  const gate = await assertTraceabilityForApproval(actor, cert.calibrationRecordId, null, db);
  if (gate.status === 'WARNING') {
    throw new AppError('CONFLICT', [
      { field: 'traceability', issue: 'unresolved_traceability_warning_blocks_issuance' },
    ]);
  }
  await assertSnapshotFresh(cert, db);

  const snapshot: CertificateSnapshot = {
    ...(cert.snapshot as unknown as CertificateSnapshot),
    calibration: {
      ...(cert.snapshot as unknown as CertificateSnapshot).calibration,
      issueDate: new Date().toISOString().slice(0, 10),
    },
    approval: {
      ...(cert.snapshot as unknown as CertificateSnapshot).approval,
      preparedByName: (
        await db.user.findUniqueOrThrow({
          where: { id: cert.preparedByUserId },
          select: { fullName: true },
        })
      ).fullName,
      reviewedByName: cert.reviewedByUserId
        ? (
            await db.user.findUniqueOrThrow({
              where: { id: cert.reviewedByUserId },
              select: { fullName: true },
            })
          ).fullName
        : null,
      approvedByName: cert.approvedByUserId
        ? (
            await db.user.findUniqueOrThrow({
              where: { id: cert.approvedByUserId },
              select: { fullName: true },
            })
          ).fullName
        : null,
      issuedByName: (
        await db.user.findUniqueOrThrow({ where: { id: actor.id }, select: { fullName: true } })
      ).fullName,
      approvedAt: cert.approvedAt?.toISOString() ?? null,
      issuedAt: new Date().toISOString(),
    },
  };
  // Issuance freezes the issue date and authorized signatories into the PDF and snapshot hash.
  const issuedSnapshotSha256 = canonicalSnapshotSha256(snapshot);
  const { pdfCertificateId } = await generateCertificatePdf(actor, snapshot, cert.equipmentId, {
    db,
  });
  const originalPdf = await db.certificate.findUniqueOrThrow({
    where: { id: cert.pdfCertificateId },
    select: { storageKey: true },
  });

  await db.$transaction(async (tx) => {
    await tx.calibrationCertificate.update({
      where: { id },
      data: {
        status: 'ISSUED',
        issuedByUserId: actor.id,
        issuedAt: new Date(),
        snapshot: snapshot as unknown as Prisma.InputJsonObject,
        snapshotSha256: issuedSnapshotSha256,
        pdfCertificateId,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CALIBRATION_CERTIFICATE_ISSUED',
      entityType: 'calibration_certificate',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        certificateNumber: cert.certificateNumber,
        previousSha256: cert.snapshotSha256,
        issuedSnapshotSha256,
        previousStorageKey: originalPdf.storageKey,
        traceabilityEvaluation: gate.snapshot,
      },
    });
  });
  return getGeneratedCertificateById(id, db);
}

export async function withdrawGeneratedCertificate(
  actor: AuditActor,
  id: string,
  reason: string,
  db: PrismaClient = getDb(),
): Promise<GeneratedCertificateDto> {
  const trimmed = reason.trim();
  if (!trimmed) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'reason', issue: 'required' }]);
  }
  const cert = await db.calibrationCertificate.findUnique({
    where: { id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!cert) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), cert.equipment);
  if (cert.status !== 'ISSUED') {
    throw new AppError('CONFLICT', [{ field: 'status', issue: 'must_be_issued' }]);
  }
  await db.$transaction(async (tx) => {
    await tx.calibrationCertificate.update({
      where: { id },
      data: {
        status: 'WITHDRAWN',
        withdrawnByUserId: actor.id,
        withdrawnAt: new Date(),
        withdrawalReason: trimmed,
      },
    });
    await tx.certificate.update({
      where: { id: cert.pdfCertificateId },
      data: { deletedAt: new Date() },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CALIBRATION_CERTIFICATE_WITHDRAWN',
      entityType: 'calibration_certificate',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { certificateNumber: cert.certificateNumber, reason: trimmed },
    });
  });
  return getGeneratedCertificateById(id, db);
}
