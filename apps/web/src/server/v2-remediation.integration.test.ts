import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newUuidV7 } from '@toolcare/domain';
import { POST as deptPost } from '@/app/api/v1/departments/route';
import { POST as locPost } from '@/app/api/v1/locations/route';
import { POST as catPost } from '@/app/api/v1/categories/route';
import { POST as eqPost } from '@/app/api/v1/equipment/route';
import { POST as eqCalPost } from '@/app/api/v1/equipment/[id]/calibrations/route';
import { POST as obsPost } from '@/app/api/v1/calibrations/[id]/observations/route';
import { POST as calReqPost } from '@/app/api/v1/calibrations/requests/route';
import { POST as calReqAdvPost } from '@/app/api/v1/calibrations/requests/[id]/advance/route';
import { POST as supPost } from '@/app/api/v1/suppliers/route';
import { POST as supQualPost } from '@/app/api/v1/suppliers/[id]/qualify/route';
import { POST as supScopesPost } from '@/app/api/v1/suppliers/[id]/scopes/route';
import { POST as refStdPost } from '@/app/api/v1/traceability/reference-standards/route';
import { POST as traceLinkPost } from '@/app/api/v1/traceability/links/route';
import { POST as traceLinkVerifyPost } from '@/app/api/v1/traceability/links/[id]/verify/route';
import {
  GET as conformityGet,
  POST as conformityPost,
} from '@/app/api/v1/conformity-evaluations/route';
import {
  GET as genCertListGet,
  POST as genCertPost,
} from '@/app/api/v1/generated-certificates/route';
import { GET as genCertGet } from '@/app/api/v1/generated-certificates/[id]/route';
import { GET as genCertPdfGet } from '@/app/api/v1/generated-certificates/[id]/pdf/route';
import { POST as genCertReviewPost } from '@/app/api/v1/generated-certificates/[id]/review/route';
import { POST as genCertApprovePost } from '@/app/api/v1/generated-certificates/[id]/approve/route';
import { POST as genCertIssuePost } from '@/app/api/v1/generated-certificates/[id]/issue/route';
import { POST as genCertWithdrawPost } from '@/app/api/v1/generated-certificates/[id]/withdraw/route';
import { getDb } from '@/server/db';
import { getMigratorDb } from '@/test/helpers';
import {
  buildRequest,
  callRoute,
  createTestActor,
  ensureTestRbacSeeded,
  uniqueSuffix,
  type TestActor,
} from '@/test/helpers';

interface SetupFixture {
  readonly equipmentId: string;
  readonly requestId: string;
  readonly calibrationRecordId: string;
  readonly providerId: string;
  readonly referenceStandardId: string;
  readonly certificateId: string;
  readonly observationId: string;
}

describe('F-009/F-014/F-015/F-016/F-025/F-031 remediation integration suite', () => {
  let recorder: TestActor; // QA_ENGINEER: creates records/requests
  let reviewer: TestActor; // QA_MANAGER: independent technical review
  let approver: TestActor; // ADMIN: independent approval
  let issuer: TestActor; // SUPER_ADMIN: independent issuance/withdrawal
  let viewer: TestActor;
  let departmentId: string;
  let locationId: string;
  let categoryId: string;

  beforeAll(async () => {
    await ensureTestRbacSeeded();
    recorder = await createTestActor('QA_ENGINEER');
    reviewer = await createTestActor('QA_MANAGER', { reauthenticated: true });
    approver = await createTestActor('ADMIN', { reauthenticated: true });
    issuer = await createTestActor('SUPER_ADMIN', { reauthenticated: true });
    viewer = await createTestActor('VIEWER');

    const d = await callRoute(
      deptPost,
      buildRequest('/api/v1/departments', {
        method: 'POST',
        actor: reviewer,
        body: {
          code: `RMD-${uniqueSuffix('d').slice(-5).toUpperCase()}`,
          name: 'Remediation Dept',
        },
      }),
    );
    departmentId = ((await d.json()) as { data: { id: string } }).data.id;
    const l = await callRoute(
      locPost,
      buildRequest('/api/v1/locations', {
        method: 'POST',
        actor: reviewer,
        body: { code: `RML-${uniqueSuffix('l').slice(-5).toUpperCase()}`, name: 'Remediation Lab' },
      }),
    );
    locationId = ((await l.json()) as { data: { id: string } }).data.id;
    const c = await callRoute(
      catPost,
      buildRequest('/api/v1/categories', {
        method: 'POST',
        actor: reviewer,
        body: { code: `RMC-${uniqueSuffix('c').slice(-5).toUpperCase()}`, name: 'Dimensional' },
      }),
    );
    categoryId = ((await c.json()) as { data: { id: string } }).data.id;
  });

  afterAll(async () => {
    // Restore policy flags so other integration suites in this run are unaffected.
    await getDb().companySettings.update({
      where: { id: 1 },
      data: { requireMfaForApproval: false, requireCompetencyForApproval: false },
    });
  });

  async function createValidTraceabilityFixture(prefix: string): Promise<SetupFixture> {
    const eqRes = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: recorder,
        body: {
          equipmentCode: `RMEQ-${prefix}-${uniqueSuffix('e').slice(-5).toUpperCase()}`,
          name: `Caliper ${prefix}`,
          categoryId,
          manufacturer: 'Mitutoyo',
          model: '500-197',
          serialNumber: uniqueSuffix('sn'),
          departmentId,
          locationId,
          measurementRange: '0-150 mm',
          resolution: '0.01 mm',
          accuracySpec: '+/-0.02 mm',
          calibrationRequired: true,
          calibrationIntervalDays: 365,
          calibrationWorkflowMode: 'INTERNAL_CALIBRATION',
          acceptanceCriteria: '+/-0.02 mm',
        },
      }),
    );
    expect(eqRes.status).toBe(201);
    const equipmentId = ((await eqRes.json()) as { data: { id: string } }).data.id;

    const reqRes = await callRoute(
      calReqPost,
      buildRequest('/api/v1/calibrations/requests', {
        method: 'POST',
        actor: recorder,
        body: {
          equipmentId,
          workflowMode: 'INTERNAL_CALIBRATION',
          acceptanceRequirements: 'Dimensional verification per internal SOP',
        },
      }),
    );
    expect(reqRes.status).toBe(201);
    const requestId = ((await reqRes.json()) as { data: { id: string } }).data.id;

    const calRes = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${equipmentId}/calibrations`, {
        method: 'POST',
        actor: recorder,
        body: {
          performedOn: '2026-12-28',
          result: 'PASS',
          performedByType: 'INTERNAL',
          performedByName: 'ToolCare Metrology Lab',
          calibrationRequestId: requestId,
          calibrationStandard: 'Grade 0 Gauge Block Set',
          asFoundNotes: 'Within tolerance',
          asLeftNotes: 'Adjusted and verified',
          temperatureC: 20.1,
          humidityPct: 45,
          uncertaintySummary: 'U = 0.006 mm (k=2, ~95%)',
        },
      }),
      { id: equipmentId },
    );
    expect(calRes.status).toBe(201);
    const calibrationRecordId = ((await calRes.json()) as { data: { id: string } }).data.id;

    const obsRes = await callRoute(
      obsPost,
      buildRequest(`/api/v1/calibrations/${calibrationRecordId}/observations`, {
        method: 'POST',
        actor: recorder,
        body: {
          pointLabel: 'P1',
          nominalValue: 50,
          measuredValue: 50.004,
          unit: 'mm',
          toleranceMin: 49.98,
          toleranceMax: 50.02,
          expandedUncertainty: 0.006,
          passed: true,
        },
      }),
      { id: calibrationRecordId },
    );
    expect(obsRes.status).toBe(201);
    const observationId = ((await obsRes.json()) as { data: { id: string } }).data.id;

    const supRes = await callRoute(
      supPost,
      buildRequest('/api/v1/suppliers', {
        method: 'POST',
        actor: recorder,
        body: {
          code: `RMS-${uniqueSuffix('s').slice(-6).toUpperCase()}`,
          name: 'Accredited Dimensional Lab',
          accreditationBody: 'NABL',
          accreditationNumber: 'NABL-M-1234',
          accreditedUntil: '2028-01-01',
        },
      }),
    );
    expect(supRes.status).toBe(201);
    const providerId = ((await supRes.json()) as { data: { id: string } }).data.id;

    const scopeRes = await callRoute(
      supScopesPost,
      buildRequest(`/api/v1/suppliers/${providerId}/scopes`, {
        method: 'POST',
        actor: recorder,
        body: {
          quantityMeasured: 'Dimensional',
          instrumentCategory: 'Caliper',
          minRange: 0,
          maxRange: 300,
          unit: 'mm',
          cmcUncertainty: '0.004 mm',
          verifiedOn: '2026-11-01',
        },
      }),
      { id: providerId },
    );
    expect(scopeRes.status).toBe(201);

    expect(
      (
        await callRoute(
          supQualPost,
          buildRequest(`/api/v1/suppliers/${providerId}/qualify`, {
            method: 'POST',
            actor: reviewer,
            body: { qualificationStatus: 'QUALIFIED' },
          }),
          { id: providerId },
        )
      ).status,
    ).toBe(200);

    const stdRes = await callRoute(
      refStdPost,
      buildRequest('/api/v1/traceability/reference-standards', {
        method: 'POST',
        actor: recorder,
        body: {
          standardCode: `RMRS-${uniqueSuffix('r').slice(-6).toUpperCase()}`,
          name: 'Master Gauge Block Set',
          manufacturer: 'Mitutoyo',
          serialNumber: uniqueSuffix('rsn'),
          parameter: 'Length',
          measurementRange: '0-100 mm',
          calibrationCertNumber: `CERT-${uniqueSuffix('c').slice(-6).toUpperCase()}`,
          expiresOn: '2028-01-01',
          nmiTraceabilityRef: 'NIST Test 821/2026',
        },
      }),
    );
    expect(stdRes.status).toBe(201);
    const referenceStandardId = ((await stdRes.json()) as { data: { id: string } }).data.id;

    // Upload an actual (minimal valid PDF) calibration evidence certificate for the link.
    const { uploadCertificate } = await import('@/server/certificates-service');
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n', 'ascii');
    const uploaded = await uploadCertificate(
      { id: recorder.id, ipAddress: '127.0.0.1', requestId: uniqueSuffix('req') },
      {
        rawFilename: `${prefix}-traceability-evidence.pdf`,
        bytes: pdf,
        declaredMimeType: 'application/pdf',
        equipmentId,
      },
    );

    const linkRes = await callRoute(
      traceLinkPost,
      buildRequest('/api/v1/traceability/links', {
        method: 'POST',
        actor: recorder,
        body: {
          equipmentId,
          calibrationRecordId,
          providerId,
          referenceStandardId,
          certificateId: uploaded.certificate.id,
          siEvidenceRef: 'SI metre via NIST-traceable gauge blocks',
        },
      }),
    );
    expect(linkRes.status).toBe(201);
    const linkId = ((await linkRes.json()) as { data: { id: string } }).data.id;
    const verifyRes = await callRoute(
      traceLinkVerifyPost,
      buildRequest(`/api/v1/traceability/links/${linkId}/verify`, {
        method: 'POST',
        actor: reviewer,
      }),
      { id: linkId },
    );
    expect(verifyRes.status).toBe(200);
    const linkStatus = ((await verifyRes.json()) as { data: { status: string } }).data.status;
    expect(linkStatus).toBe('VERIFIED');

    return {
      equipmentId,
      requestId,
      calibrationRecordId,
      providerId,
      referenceStandardId,
      certificateId: uploaded.certificate.id,
      observationId,
    };
  }

  async function advanceToApproved(requestId: string): Promise<void> {
    for (const stage of [
      'REQUEST_REVIEWED',
      'EQUIPMENT_PREPARED',
      'DISPATCHED_OR_IN_LAB',
      'CALIBRATION_PERFORMED',
    ]) {
      const res = await callRoute(
        calReqAdvPost,
        buildRequest(`/api/v1/calibrations/requests/${requestId}/advance`, {
          method: 'POST',
          actor: recorder,
          body: { targetStage: stage },
        }),
        { id: requestId },
      );
      expect(res.status).toBe(200);
    }
    // Self-review blocked (F-016)
    expect(
      (
        await callRoute(
          calReqAdvPost,
          buildRequest(`/api/v1/calibrations/requests/${requestId}/advance`, {
            method: 'POST',
            actor: recorder,
            body: { targetStage: 'TECHNICAL_REVIEWED' },
          }),
          { id: requestId },
        )
      ).status,
    ).toBe(403);
    // Step-up reauth required for review (F-016)
    const noReauth = await createTestActor('QA_MANAGER', { reauthenticated: false });
    expect(
      (
        await callRoute(
          calReqAdvPost,
          buildRequest(`/api/v1/calibrations/requests/${requestId}/advance`, {
            method: 'POST',
            actor: noReauth,
            body: { targetStage: 'TECHNICAL_REVIEWED' },
          }),
          { id: requestId },
        )
      ).status,
    ).toBe(403);

    for (const [stage, actor] of [
      ['TECHNICAL_REVIEWED', reviewer],
      ['ACCEPTANCE_EVALUATED', recorder],
      ['APPROVED', approver],
    ] as const) {
      const res = await callRoute(
        calReqAdvPost,
        buildRequest(`/api/v1/calibrations/requests/${requestId}/advance`, {
          method: 'POST',
          actor,
          body: { targetStage: stage, notes: 'Reviewed against acceptance criteria' },
        }),
        { id: requestId },
      );
      expect(res.status, `stage ${stage} with ${actor.role}`).toBe(200);
    }
  }

  it('F-015: ILAC G8 decision rules produce INDETERMINATE/PASS/FAIL, enforce recorder independence and append-only storage', async () => {
    const fx = await createValidTraceabilityFixture('G8');

    const guard = await callRoute(
      conformityPost,
      buildRequest('/api/v1/conformity-evaluations', {
        method: 'POST',
        actor: reviewer,
        body: {
          calibrationRecordId: fx.calibrationRecordId,
          decisionRule: 'GUARD_BAND_U_MINUS_2U',
          measuredValue: 50.012,
          unit: 'mm',
          lowerLimit: 49.98,
          upperLimit: 50.02,
          expandedUncertainty: 0.006,
          sourceObservationId: fx.observationId,
        },
      }),
    );
    expect(guard.status).toBe(201);
    const guardData = (
      (await guard.json()) as {
        data: { outcome: string; statement: string; acceptanceUpperLimit: number };
      }
    ).data;
    expect(guardData.outcome).toBe('INDETERMINATE');
    expect(guardData.statement).toContain('INDETERMINATE');
    expect(guardData.acceptanceUpperLimit).toBeCloseTo(50.008, 6);

    const simple = await callRoute(
      conformityPost,
      buildRequest('/api/v1/conformity-evaluations', {
        method: 'POST',
        actor: approver,
        body: {
          calibrationRecordId: fx.calibrationRecordId,
          decisionRule: 'SIMPLE_ACCEPTANCE',
          measuredValue: 50.004,
          unit: 'mm',
          lowerLimit: 49.98,
          upperLimit: 50.02,
          expandedUncertainty: 0.006,
        },
      }),
    );
    expect(simple.status).toBe(201);
    expect(((await simple.json()) as { data: { outcome: string } }).data.outcome).toBe('PASS');

    const fail = await callRoute(
      conformityPost,
      buildRequest('/api/v1/conformity-evaluations', {
        method: 'POST',
        actor: approver,
        body: {
          calibrationRecordId: fx.calibrationRecordId,
          decisionRule: 'SIMPLE_ACCEPTANCE',
          measuredValue: 50.03,
          unit: 'mm',
          lowerLimit: 49.98,
          upperLimit: 50.02,
          expandedUncertainty: 0.006,
        },
      }),
    );
    expect(fail.status).toBe(201);
    expect(((await fail.json()) as { data: { outcome: string } }).data.outcome).toBe('FAIL');

    // Recorder cannot perform independent conformity assessment.
    const self = await callRoute(
      conformityPost,
      buildRequest('/api/v1/conformity-evaluations', {
        method: 'POST',
        actor: recorder,
        body: {
          calibrationRecordId: fx.calibrationRecordId,
          decisionRule: 'SIMPLE_ACCEPTANCE',
          measuredValue: 50.004,
          unit: 'mm',
          lowerLimit: 49.98,
          upperLimit: 50.02,
          expandedUncertainty: 0.006,
        },
      }),
    );
    expect(self.status).toBe(403);

    const list = await callRoute(
      conformityGet,
      buildRequest(`/api/v1/conformity-evaluations?calibrationRecordId=${fx.calibrationRecordId}`, {
        actor: viewer,
      }),
    );
    expect(list.status).toBe(200);
    expect(((await list.json()) as { data: unknown[] }).data.length).toBe(3);

    // Append-only enforcement at DB level (even for the migrator role).
    const migrated = getMigratorDb();
    try {
      const row = await getDb().conformityEvaluation.findFirstOrThrow({
        where: { calibrationRecordId: fx.calibrationRecordId },
      });
      await expect(
        migrated.conformityEvaluation.update({
          where: { id: row.id },
          data: { outcome: 'PASS' },
        }),
      ).rejects.toThrow(/append-only|delete|trigger|prohibited/i);
    } finally {
      await migrated.$disconnect();
    }
  });

  it('F-009: traceability gate blocks approval on MISSING/INVALID and persists evaluation snapshots on success', async () => {
    const fx = await createValidTraceabilityFixture('GATE');
    for (const stage of [
      'REQUEST_REVIEWED',
      'EQUIPMENT_PREPARED',
      'DISPATCHED_OR_IN_LAB',
      'CALIBRATION_PERFORMED',
    ]) {
      expect(
        (
          await callRoute(
            calReqAdvPost,
            buildRequest(`/api/v1/calibrations/requests/${fx.requestId}/advance`, {
              method: 'POST',
              actor: recorder,
              body: { targetStage: stage },
            }),
            { id: fx.requestId },
          )
        ).status,
      ).toBe(200);
    }

    // Withdraw the linked evidence certificate -> chain becomes INVALID/CERTIFICATE_WITHDRAWN.
    await getDb().certificate.update({
      where: { id: fx.certificateId },
      data: { deletedAt: new Date() },
    });
    expect(
      (
        await callRoute(
          calReqAdvPost,
          buildRequest(`/api/v1/calibrations/requests/${fx.requestId}/advance`, {
            method: 'POST',
            actor: reviewer,
            body: { targetStage: 'TECHNICAL_REVIEWED', notes: 'technical recommender note' },
          }),
          { id: fx.requestId },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await callRoute(
          calReqAdvPost,
          buildRequest(`/api/v1/calibrations/requests/${fx.requestId}/advance`, {
            method: 'POST',
            actor: recorder,
            body: { targetStage: 'ACCEPTANCE_EVALUATED' },
          }),
          { id: fx.requestId },
        )
      ).status,
    ).toBe(200);

    const blocked = await callRoute(
      calReqAdvPost,
      buildRequest(`/api/v1/calibrations/requests/${fx.requestId}/advance`, {
        method: 'POST',
        actor: approver,
        body: { targetStage: 'APPROVED', notes: 'attempt to approve without valid traceability' },
      }),
      { id: fx.requestId },
    );
    expect(blocked.status).toBe(409);
    const blockedBody = (await blocked.json()) as { error: { details?: { issue: string }[] } };
    expect(blockedBody.error.details?.[0]?.issue).toContain('CERTIFICATE_WITHDRAWN');

    // Restore valid certificate, approval succeeds with traceability snapshot in history + audit.
    await getDb().certificate.update({
      where: { id: fx.certificateId },
      data: { deletedAt: null },
    });
    const ok = await callRoute(
      calReqAdvPost,
      buildRequest(`/api/v1/calibrations/requests/${fx.requestId}/advance`, {
        method: 'POST',
        actor: approver,
        body: { targetStage: 'APPROVED', notes: 'traceability restored and re-evaluated' },
      }),
      { id: fx.requestId },
    );
    expect(ok.status).toBe(200);
    const requestRow = await getDb().calibrationRequest.findUniqueOrThrow({
      where: { id: fx.requestId },
    });
    const history = requestRow.stageHistory as { traceabilitySnapshot?: { status: string } }[];
    expect(history.some((h) => h.traceabilitySnapshot?.status === 'VERIFIED')).toBe(true);
    const audit = await getDb().auditLog.findFirstOrThrow({
      where: { action: 'TRACEABILITY_CHAIN_EVALUATED', entityId: fx.calibrationRecordId },
      orderBy: { id: 'desc' },
    });
    expect((audit.summary as { status?: string }).status).toBe('VERIFIED');
  });

  it('F-014: controlled certificate lifecycle, valid PDF bytes, DB immutability, withdrawal and reissue', async () => {
    const fx = await createValidTraceabilityFixture('CERT');
    await advanceToApproved(fx.requestId);

    // Statement of conformity requires an evaluated decision rule (no fabricated PASS/FAIL).
    const noConformity = await callRoute(
      genCertPost,
      buildRequest('/api/v1/generated-certificates', {
        method: 'POST',
        actor: recorder,
        body: { calibrationRecordId: fx.calibrationRecordId, includeConformityStatement: true },
      }),
    );
    expect(noConformity.status).toBe(400);

    const evalRes = await callRoute(
      conformityPost,
      buildRequest('/api/v1/conformity-evaluations', {
        method: 'POST',
        actor: reviewer,
        body: {
          calibrationRecordId: fx.calibrationRecordId,
          decisionRule: 'SIMPLE_ACCEPTANCE',
          measuredValue: 50.004,
          unit: 'mm',
          lowerLimit: 49.98,
          upperLimit: 50.02,
          expandedUncertainty: 0.006,
          sourceObservationId: fx.observationId,
        },
      }),
    );
    expect(evalRes.status).toBe(201);
    const statement = ((await evalRes.json()) as { data: { statement: string } }).data.statement;

    const draftRes = await callRoute(
      genCertPost,
      buildRequest('/api/v1/generated-certificates', {
        method: 'POST',
        actor: recorder,
        body: { calibrationRecordId: fx.calibrationRecordId, includeConformityStatement: true },
      }),
    );
    expect(draftRes.status).toBe(201);
    const draft = (
      (await draftRes.json()) as {
        data: {
          id: string;
          certificateNumber: string;
          status: string;
          pdfCertificateId: string;
          snapshotSha256: string;
        };
      }
    ).data;
    expect(draft.status).toBe('DRAFT');
    expect(draft.snapshotSha256).toMatch(/^[0-9a-f]{64}$/);

    // Download the rendered PDF and validate header, catalog, EOF, and content.
    const pdfRes = await callRoute(
      genCertPdfGet,
      buildRequest(`/api/v1/generated-certificates/${draft.id}/pdf`, { actor: viewer }),
      { id: draft.id },
    );
    expect(pdfRes.status).toBe(200);
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    expect(pdfBytes.subarray(0, 8).toString('ascii')).toBe('%PDF-1.4');
    expect(pdfBytes.toString('latin1')).toContain('/Type /Catalog');
    expect(pdfBytes.subarray(-6).toString('ascii')).toContain('%%EOF');
    expect(pdfBytes.toString('latin1')).toContain(draft.certificateNumber);
    expect(pdfBytes.toString('latin1')).toContain('ToolCare Test Co');
    expect(pdfBytes.toString('latin1')).toContain('STATEMENT OF CONFORMITY');
    expect(pdfBytes.toString('latin1')).toContain('P1: nominal 50, measured 50.004');
    const { downloadCertificate } = await import('@/server/certificates-service');
    const stored = await downloadCertificate(
      { id: viewer.id, ipAddress: '127.0.0.1', requestId: uniqueSuffix('dl') },
      draft.pdfCertificateId,
    );
    const storedRow = await getDb().certificate.findUniqueOrThrow({
      where: { id: draft.pdfCertificateId },
    });
    expect(stored.bytes.equals(pdfBytes)).toBe(true);
    expect(createHash('sha256').update(pdfBytes).digest('hex')).toBe(storedRow.sha256);
    expect(pdfBytes.toString('latin1')).toContain('PASS \\(conforming\\)');
    expect(pdfBytes.toString('latin1')).toContain('Provider: Accredited Dimensional Lab');
    expect(statement).toContain('PASS (conforming)');

    // SoD: preparer cannot review; reviewer cannot approve; approver cannot issue.
    expect(
      (
        await callRoute(
          genCertReviewPost,
          buildRequest(`/api/v1/generated-certificates/${draft.id}/review`, {
            method: 'POST',
            actor: recorder,
            body: { notes: 'self review' },
          }),
          { id: draft.id },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          genCertReviewPost,
          buildRequest(`/api/v1/generated-certificates/${draft.id}/review`, {
            method: 'POST',
            actor: reviewer,
            body: { notes: 'independent technical review' },
          }),
          { id: draft.id },
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await callRoute(
          genCertApprovePost,
          buildRequest(`/api/v1/generated-certificates/${draft.id}/approve`, {
            method: 'POST',
            actor: reviewer,
            body: { notes: 'self approval' },
          }),
          { id: draft.id },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          genCertApprovePost,
          buildRequest(`/api/v1/generated-certificates/${draft.id}/approve`, {
            method: 'POST',
            actor: approver,
            body: { notes: 'authorized signatory approval' },
          }),
          { id: draft.id },
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await callRoute(
          genCertIssuePost,
          buildRequest(`/api/v1/generated-certificates/${draft.id}/issue`, {
            method: 'POST',
            actor: approver,
          }),
          { id: draft.id },
        )
      ).status,
    ).toBe(403);
    const issueRes = await callRoute(
      genCertIssuePost,
      buildRequest(`/api/v1/generated-certificates/${draft.id}/issue`, {
        method: 'POST',
        actor: issuer,
      }),
      { id: draft.id },
    );
    expect(issueRes.status).toBe(200);
    const issued = (
      (await issueRes.json()) as {
        data: {
          status: string;
          snapshotSha256: string;
          snapshot: { calibration: { issueDate: string }; approval: { issuedByName: string } };
        };
      }
    ).data;
    expect(issued.status).toBe('ISSUED');
    expect(issued.snapshot.calibration.issueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(issued.snapshot.approval.issuedByName).toBe(issuer.fullName);
    expect(issued.snapshotSha256).not.toBe(draft.snapshotSha256);

    // DB-level immutability of issued certificate snapshot and deletion.
    const migrated = getMigratorDb();
    try {
      await expect(
        migrated.calibrationCertificate.update({
          where: { id: draft.id },
          data: { snapshot: { tampered: true } },
        }),
      ).rejects.toThrow();
      await expect(
        migrated.calibrationCertificate.delete({ where: { id: draft.id } }),
      ).rejects.toThrow();
      const unchanged = await getDb().calibrationCertificate.findUniqueOrThrow({
        where: { id: draft.id },
      });
      expect(unchanged.snapshotSha256).toBe(issued.snapshotSha256);
      expect(unchanged.status).toBe('ISSUED');
    } finally {
      await migrated.$disconnect();
    }

    // Withdrawal requires documented reason and disables the PDF download.
    expect(
      (
        await callRoute(
          genCertWithdrawPost,
          buildRequest(`/api/v1/generated-certificates/${draft.id}/withdraw`, {
            method: 'POST',
            actor: issuer,
            body: { reason: '' },
          }),
          { id: draft.id },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await callRoute(
          genCertWithdrawPost,
          buildRequest(`/api/v1/generated-certificates/${draft.id}/withdraw`, {
            method: 'POST',
            actor: issuer,
            body: { reason: 'Issued with superseded environmental record' },
          }),
          { id: draft.id },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await callRoute(
          genCertPdfGet,
          buildRequest(`/api/v1/generated-certificates/${draft.id}/pdf`, { actor: viewer }),
          { id: draft.id },
        )
      ).status,
    ).toBe(404);

    // Controlled reissue with documented reason supersedes the withdrawn certificate.
    const reissueRes = await callRoute(
      genCertPost,
      buildRequest('/api/v1/generated-certificates', {
        method: 'POST',
        actor: recorder,
        body: {
          calibrationRecordId: fx.calibrationRecordId,
          includeConformityStatement: true,
          supersedesCertificateId: draft.id,
          reissueReason: 'Reissued after documented withdrawal',
        },
      }),
    );
    expect(reissueRes.status, JSON.stringify(await reissueRes.clone().json())).toBe(201);
    const reissue = (
      (await reissueRes.json()) as {
        data: { revision: number; status: string; supersedesCertificateId: string };
      }
    ).data;
    expect(reissue.revision).toBe(2);
    expect(reissue.status).toBe('DRAFT');
    expect(reissue.supersedesCertificateId).toBe(draft.id);
    const oldCert = await getDb().calibrationCertificate.findUniqueOrThrow({
      where: { id: draft.id },
    });
    expect(oldCert.status).toBe('WITHDRAWN');

    const listRes = await callRoute(
      genCertListGet,
      buildRequest(`/api/v1/generated-certificates?calibrationRecordId=${fx.calibrationRecordId}`, {
        actor: viewer,
      }),
    );
    expect(listRes.status).toBe(200);
    expect(((await listRes.json()) as { data: unknown[] }).data.length).toBe(2);
    const singleRes = await callRoute(
      genCertGet,
      buildRequest(`/api/v1/generated-certificates/${draft.id}`, { actor: viewer }),
      { id: draft.id },
    );
    expect(singleRes.status).toBe(200);
    expect(((await singleRes.json()) as { data: { status: string } }).data.status).toBe(
      'WITHDRAWN',
    );
  });

  it('F-025: configurable MFA and competency policies gate independent approval decisions', async () => {
    const fx = await createValidTraceabilityFixture('POLICY');
    await advanceToApproved(fx.requestId);
    const evalRes = await callRoute(
      conformityPost,
      buildRequest('/api/v1/conformity-evaluations', {
        method: 'POST',
        actor: reviewer,
        body: {
          calibrationRecordId: fx.calibrationRecordId,
          decisionRule: 'SIMPLE_ACCEPTANCE',
          measuredValue: 50.004,
          unit: 'mm',
          lowerLimit: 49.98,
          upperLimit: 50.02,
          expandedUncertainty: 0.006,
        },
      }),
    );
    expect(evalRes.status).toBe(201);
    const draftRes = await callRoute(
      genCertPost,
      buildRequest('/api/v1/generated-certificates', {
        method: 'POST',
        actor: recorder,
        body: { calibrationRecordId: fx.calibrationRecordId },
      }),
    );
    expect(draftRes.status).toBe(201);
    const certId = ((await draftRes.json()) as { data: { id: string } }).data.id;
    expect(
      (
        await callRoute(
          genCertReviewPost,
          buildRequest(`/api/v1/generated-certificates/${certId}/review`, {
            method: 'POST',
            actor: reviewer,
            body: {},
          }),
          { id: certId },
        )
      ).status,
    ).toBe(200);

    await getDb().companySettings.update({
      where: { id: 1 },
      data: { requireMfaForApproval: true, requireCompetencyForApproval: true },
    });
    try {
      const blocked = await callRoute(
        genCertApprovePost,
        buildRequest(`/api/v1/generated-certificates/${certId}/approve`, {
          method: 'POST',
          actor: approver,
          body: {},
        }),
        { id: certId },
      );
      expect(blocked.status).toBe(403);
      expect(
        ((await blocked.json()) as { error: { details?: { issue: string }[] } }).error.details?.[0]
          ?.issue,
      ).toContain('mfa_required_for_approval_role');

      await getDb().user.update({
        where: { id: approver.id },
        data: { mfaEnabled: true },
      });
      await getDb().personnelCompetency.create({
        data: {
          id: newUuidV7(),
          userId: approver.id,
          activityScope: 'Certificate approval and authorized signatory',
          qualificationLevel: 'Senior Metrologist',
          assessmentOutcome: 'COMPETENT',
          assessedOn: new Date('2026-01-10T00:00:00.000Z'),
          isAuthorized: true,
          authorizedByUserId: issuer.id,
          authorizedAt: new Date(),
          expiresOn: new Date('2028-01-01T00:00:00.000Z'),
        },
      });
      const allowed = await callRoute(
        genCertApprovePost,
        buildRequest(`/api/v1/generated-certificates/${certId}/approve`, {
          method: 'POST',
          actor: approver,
          body: {},
        }),
        { id: certId },
      );
      expect(allowed.status).toBe(200);
    } finally {
      await getDb().companySettings.update({
        where: { id: 1 },
        data: { requireMfaForApproval: false, requireCompetencyForApproval: false },
      });
    }
  });

  it('F-031: measurement observations remain append-only at DB trigger level', async () => {
    const fx = await createValidTraceabilityFixture('IMMUT');
    const migrated = getMigratorDb();
    try {
      await expect(
        migrated.measurementObservation.update({
          where: { id: fx.observationId },
          data: { measuredValue: 49.999 },
        }),
      ).rejects.toThrow(/append-only|delete|trigger|prohibited/i);
      await expect(
        migrated.measurementObservation.delete({ where: { id: fx.observationId } }),
      ).rejects.toThrow(/append-only|delete|trigger|prohibited/i);
    } finally {
      await migrated.$disconnect();
    }
  });
});
