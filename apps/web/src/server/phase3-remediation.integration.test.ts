import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { POST as deptPost } from '@/app/api/v1/departments/route';
import { POST as locPost } from '@/app/api/v1/locations/route';
import { POST as catPost } from '@/app/api/v1/categories/route';
import { GET as eqListGet, POST as eqPost } from '@/app/api/v1/equipment/route';
import { GET as eqGet, PATCH as eqPatch } from '@/app/api/v1/equipment/[id]/route';
import { GET as eqCalGet, POST as eqCalPost } from '@/app/api/v1/equipment/[id]/calibrations/route';
import {
  GET as eqMaintGet,
  POST as eqMaintPost,
} from '@/app/api/v1/equipment/[id]/maintenance/route';
import { POST as obsPost } from '@/app/api/v1/calibrations/[id]/observations/route';
import { POST as calSupPost } from '@/app/api/v1/calibrations/[id]/supersede/route';
import { GET as calReqListGet, POST as calReqPost } from '@/app/api/v1/calibrations/requests/route';
import { POST as calReqAdvPost } from '@/app/api/v1/calibrations/requests/[id]/advance/route';
import { POST as supPost } from '@/app/api/v1/suppliers/route';
import { POST as supQualPost } from '@/app/api/v1/suppliers/[id]/qualify/route';
import { POST as supScopesPost } from '@/app/api/v1/suppliers/[id]/scopes/route';
import { POST as refStdPost } from '@/app/api/v1/traceability/reference-standards/route';
import { POST as traceLinkPost } from '@/app/api/v1/traceability/links/route';
import { POST as traceLinkVerifyPost } from '@/app/api/v1/traceability/links/[id]/verify/route';
import { POST as conformityPost } from '@/app/api/v1/conformity-evaluations/route';
import { POST as genCertPost } from '@/app/api/v1/generated-certificates/route';
import { GET as genCertGet } from '@/app/api/v1/generated-certificates/[id]/route';
import { POST as genCertReviewPost } from '@/app/api/v1/generated-certificates/[id]/review/route';
import { POST as genCertApprovePost } from '@/app/api/v1/generated-certificates/[id]/approve/route';
import { POST as genCertIssuePost } from '@/app/api/v1/generated-certificates/[id]/issue/route';
import { POST as invDecidePost } from '@/app/api/v1/investigations/[id]/decision/route';
import { GET as ncListGet, POST as ncPost } from '@/app/api/v1/nonconformities/route';
import { POST as budgetPost } from '@/app/api/v1/uncertainty/budgets/route';
import { GET as budgetExportGet } from '@/app/api/v1/uncertainty/budgets/[id]/export/route';
import { GET as settingsGet, PATCH as settingsPatch } from '@/app/api/v1/admin/settings/route';
import { verifyGeneratedCertificateIntegrity } from '@/server/certificate-generation-service';
import { uploadCertificate } from '@/server/certificates-service';
import { getDb } from '@/server/db';
import {
  buildRequest,
  callRoute,
  createTestActor,
  ensureTestRbacSeeded,
  uniqueSuffix,
  type TestActor,
} from '@/test/helpers';

describe('Phase 3 handover remediation integration suite (F-006/F-012/F-014/F-018/F-020/F-025)', () => {
  let deptAId: string;
  let deptBId: string;
  let locId: string;
  let catId: string;
  let techA: TestActor;
  let viewerA: TestActor;
  let qaEngineer: TestActor;
  let qaManagerReviewer: TestActor;
  let adminApprover: TestActor;
  let superAdminIssuer: TestActor;

  beforeAll(async () => {
    await ensureTestRbacSeeded();
    qaEngineer = await createTestActor('QA_ENGINEER');
    qaManagerReviewer = await createTestActor('QA_MANAGER', { reauthenticated: true });
    adminApprover = await createTestActor('ADMIN', { reauthenticated: true });
    superAdminIssuer = await createTestActor('SUPER_ADMIN', { reauthenticated: true });

    const dA = await callRoute(
      deptPost,
      buildRequest('/api/v1/departments', {
        method: 'POST',
        actor: qaManagerReviewer,
        body: { code: `P3A-${uniqueSuffix('a').slice(-5).toUpperCase()}`, name: 'Phase3 Dept A' },
      }),
    );
    deptAId = ((await dA.json()) as { data: { id: string } }).data.id;

    const dB = await callRoute(
      deptPost,
      buildRequest('/api/v1/departments', {
        method: 'POST',
        actor: qaManagerReviewer,
        body: { code: `P3B-${uniqueSuffix('b').slice(-5).toUpperCase()}`, name: 'Phase3 Dept B' },
      }),
    );
    deptBId = ((await dB.json()) as { data: { id: string } }).data.id;

    techA = await createTestActor('TECHNICIAN', { departmentId: deptAId });
    viewerA = await createTestActor('VIEWER', { departmentId: deptAId });

    const locRes = await callRoute(
      locPost,
      buildRequest('/api/v1/locations', {
        method: 'POST',
        actor: qaManagerReviewer,
        body: { code: `P3L-${uniqueSuffix('l').slice(-5).toUpperCase()}`, name: 'Phase3 Lab' },
      }),
    );
    locId = ((await locRes.json()) as { data: { id: string } }).data.id;

    const catRes = await callRoute(
      catPost,
      buildRequest('/api/v1/categories', {
        method: 'POST',
        actor: qaManagerReviewer,
        body: { code: `P3C-${uniqueSuffix('c').slice(-5).toUpperCase()}`, name: 'Dimensional' },
      }),
    );
    catId = ((await catRes.json()) as { data: { id: string } }).data.id;
  });

  afterAll(async () => {
    await getDb().companySettings.update({
      where: { id: 1 },
      data: { requireCompetencyForApproval: false, requireMfaForApproval: false },
    });
  });

  it('F-018: blocks calibration recorder and investigation opener from deciding release and permits independent QA Manager', async () => {
    const eqRes = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentCode: `P3-F18-${uniqueSuffix('e').slice(-5).toUpperCase()}`,
          name: 'F-018 Pressure Gauge',
          categoryId: catId,
          manufacturer: 'WIKA',
          model: '213.53',
          serialNumber: uniqueSuffix('sn18'),
          departmentId: deptAId,
          locationId: locId,
          calibrationRequired: true,
          calibrationIntervalDays: 365,
          acceptanceCriteria: '+/-1 bar',
        },
      }),
    );
    expect(eqRes.status).toBe(201);
    const eqId = ((await eqRes.json()) as { data: { id: string } }).data.id;

    const qaManagerOpener = await createTestActor('QA_MANAGER', {
      departmentId: deptAId,
      reauthenticated: true,
    });
    const independentQaManager = await createTestActor('QA_MANAGER', {
      departmentId: deptAId,
      reauthenticated: true,
    });

    const failRes = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqId}/calibrations`, {
        method: 'POST',
        actor: qaManagerOpener,
        body: {
          performedOn: '2026-12-28',
          result: 'FAIL',
          performedByType: 'INTERNAL',
          performedByName: qaManagerOpener.fullName,
        },
      }),
      { id: eqId },
    );
    expect(failRes.status).toBe(201);
    const investigationId = ((await failRes.json()) as { data: { investigationId: string } }).data
      .investigationId;
    expect(investigationId).toBeTruthy();

    const selfDecide = await callRoute(
      invDecidePost,
      buildRequest(`/api/v1/investigations/${investigationId}/decision`, {
        method: 'POST',
        actor: qaManagerOpener,
        body: { decision: 'RELEASE_UNRESTRICTED', decisionNotes: 'Self approval attempt' },
      }),
      { id: investigationId },
    );
    expect(selfDecide.status).toBe(403);
    const errBody = (await selfDecide.json()) as {
      error: { details?: Array<{ issue: string }> };
    };
    expect(errBody.error.details?.[0]?.issue).toBe('must_be_independent_of_opener_and_recorder');

    const independentDecide = await callRoute(
      invDecidePost,
      buildRequest(`/api/v1/investigations/${investigationId}/decision`, {
        method: 'POST',
        actor: independentQaManager,
        body: {
          decision: 'RELEASE_RESTRICTED',
          restrictionText: 'Derated to 50% scale pending zero-span adjustment',
          decisionNotes: 'Independent QA Manager verification completed',
        },
      }),
      { id: investigationId },
    );
    expect(independentDecide.status).toBe(200);
    const decided = ((await independentDecide.json()) as { data: { status: string } }).data;
    expect(decided.status).toBe('CLOSED');
  });

  it('F-006: persists pairwise JCGM 100:2008 correlations, blocks unsupported covariance, and exports full correlation assumptions', async () => {
    const unsupportedRes = await callRoute(
      budgetPost,
      buildRequest('/api/v1/uncertainty/budgets', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          budgetCode: `UB-UNSUP-${uniqueSuffix('u').slice(-5).toUpperCase()}`,
          title: 'Unsupported Covariance Block Check',
          measurand: 'Length',
          unit: 'mm',
          methodProcedureRef: 'SOP-DIM-02',
          calculationMethodology: 'GUM JCGM 100:2008',
          hasUnsupportedCovariance: true,
          components: [
            {
              symbol: 'x1',
              description: 'Gauge block drift',
              componentType: 'TYPE_B',
              distribution: 'RECTANGULAR',
              inputValue: 0.004,
              unit: 'mm',
            },
          ],
        },
      }),
    );
    expect(unsupportedRes.status).toBe(400);

    const budgetRes = await callRoute(
      budgetPost,
      buildRequest('/api/v1/uncertainty/budgets', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          budgetCode: `UB-CORR-${uniqueSuffix('u').slice(-5).toUpperCase()}`,
          title: 'Correlated Thermal Expansion Budget',
          measurand: 'Length',
          unit: 'mm',
          methodProcedureRef: 'SOP-DIM-03',
          calculationMethodology: 'GUM JCGM 100:2008 §5.2.2 correlated bridge inputs',
          correlations: [
            {
              symbolA: 'x1',
              symbolB: 'x2',
              coefficientR: 0.6,
              justification: 'Shared ambient bridge drift',
            },
          ],
          components: [
            {
              symbol: 'x1',
              description: 'Reference expansion',
              componentType: 'TYPE_B',
              distribution: 'NORMAL',
              inputValue: 0.003,
              unit: 'mm',
              divisor: 1,
            },
            {
              symbol: 'x2',
              description: 'UUT thermal drift',
              componentType: 'TYPE_B',
              distribution: 'NORMAL',
              inputValue: 0.004,
              unit: 'mm',
              divisor: 1,
            },
          ],
        },
      }),
    );
    expect(budgetRes.status).toBe(201);
    const created = (
      (await budgetRes.json()) as {
        data: {
          id: string;
          evaluated: {
            hasCorrelatedComponents: boolean;
            covarianceVarianceTerm: number;
            correlationAssumption: string;
          };
        };
      }
    ).data;
    expect(created.evaluated.hasCorrelatedComponents).toBe(true);
    expect(created.evaluated.covarianceVarianceTerm).toBeCloseTo(2 * 0.003 * 0.004 * 0.6, 8);
    expect(created.evaluated.correlationAssumption).toContain('JCGM 100:2008');

    const csvRes = await callRoute(
      budgetExportGet,
      buildRequest(`/api/v1/uncertainty/budgets/${created.id}/export?format=csv`, {
        actor: viewerA,
      }),
      { id: created.id },
    );
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain('Correlation Assumption');
    expect(csvText).toContain('Shared ambient bridge drift');

    const jsonRes = await callRoute(
      budgetExportGet,
      buildRequest(`/api/v1/uncertainty/budgets/${created.id}/export?format=json`, {
        actor: viewerA,
      }),
      { id: created.id },
    );
    expect(jsonRes.status).toBe(200);
    const jsonPayload = (
      (await jsonRes.json()) as {
        data: { correlations: Array<{ symbolA: string; symbolB: string; coefficientR: number }> };
      }
    ).data;
    expect(jsonPayload.correlations).toHaveLength(1);
    expect(jsonPayload.correlations[0]?.coefficientR).toBeCloseTo(0.6, 6);
  });

  it('F-012: enforces department and owner/custodian object-level isolation while preserving central QA oversight', async () => {
    const eqBRes = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentCode: `P3-DEPTB-${uniqueSuffix('b').slice(-5).toUpperCase()}`,
          name: 'Dept B Micrometer',
          categoryId: catId,
          manufacturer: 'Mitutoyo',
          model: '293-240',
          serialNumber: uniqueSuffix('snb'),
          departmentId: deptBId,
          locationId: locId,
          calibrationRequired: true,
          calibrationIntervalDays: 365,
          acceptanceCriteria: '+/-0.002 mm',
        },
      }),
    );
    expect(eqBRes.status).toBe(201);
    const eqBId = ((await eqBRes.json()) as { data: { id: string } }).data.id;

    const ncRes = await callRoute(
      ncPost,
      buildRequest('/api/v1/nonconformities', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentId: eqBId,
          sourceType: 'CALIBRATION',
          severity: 'MEDIUM',
          title: 'Dept B Isolated Nonconformity',
          description: 'Out-of-tolerance spindle repeatability observed in Dept B',
        },
      }),
    );
    expect(ncRes.status).toBe(201);

    // Dept A TECHNICIAN and VIEWER are denied direct and filtered access to Dept B assets.
    expect(
      (
        await callRoute(eqGet, buildRequest(`/api/v1/equipment/${eqBId}`, { actor: techA }), {
          id: eqBId,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(eqGet, buildRequest(`/api/v1/equipment/${eqBId}`, { actor: viewerA }), {
          id: eqBId,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          eqListGet,
          buildRequest(`/api/v1/equipment?departmentId=${deptBId}`, { actor: techA }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          eqCalGet,
          buildRequest(`/api/v1/equipment/${eqBId}/calibrations`, { actor: viewerA }),
          { id: eqBId },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          eqMaintGet,
          buildRequest(`/api/v1/equipment/${eqBId}/maintenance`, { actor: techA }),
          { id: eqBId },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          eqMaintPost,
          buildRequest(`/api/v1/equipment/${eqBId}/maintenance`, {
            method: 'POST',
            actor: techA,
            body: {
              maintenanceType: 'PREVENTIVE',
              title: 'Cross-dept clean attempt',
              description: 'Should fail F-012 check',
              performedByName: techA.fullName,
              startedOn: '2026-12-28',
            },
          }),
          { id: eqBId },
        )
      ).status,
    ).toBe(403);

    const viewerNcList = await callRoute(
      ncListGet,
      buildRequest('/api/v1/nonconformities', { actor: viewerA }),
    );
    expect(viewerNcList.status).toBe(200);
    const ncTitles = (
      (await viewerNcList.json()) as {
        data: { nonconformities: Array<{ title: string }> };
      }
    ).data.nonconformities.map((item) => item.title);
    expect(ncTitles).not.toContain('Dept B Isolated Nonconformity');

    // Central QA Engineer (even assigned to Dept A) retains global oversight scope.
    const qaInDeptA = await createTestActor('QA_ENGINEER', { departmentId: deptAId });
    expect(
      (
        await callRoute(eqGet, buildRequest(`/api/v1/equipment/${eqBId}`, { actor: qaInDeptA }), {
          id: eqBId,
        })
      ).status,
    ).toBe(200);

    // Assigning techA as object-level custodian unlocks access specifically for eqBId.
    expect(
      (
        await callRoute(
          eqPatch,
          buildRequest(`/api/v1/equipment/${eqBId}`, {
            method: 'PATCH',
            actor: qaEngineer,
            body: { custodianUserId: techA.id },
          }),
          { id: eqBId },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await callRoute(eqGet, buildRequest(`/api/v1/equipment/${eqBId}`, { actor: techA }), {
          id: eqBId,
        })
      ).status,
    ).toBe(200);
  });

  it('F-014 & F-020: syncs workflow stage & supersession with calibration requests and verifies ISSUED certificate reissue and integrity', async () => {
    const eqRes = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentCode: `P3-WF-${uniqueSuffix('w').slice(-5).toUpperCase()}`,
          name: 'Phase3 Flow Gauge Block',
          categoryId: catId,
          manufacturer: 'Mitutoyo',
          model: '516-942',
          serialNumber: uniqueSuffix('snwf'),
          departmentId: deptAId,
          locationId: locId,
          measurementRange: '0-100 mm',
          resolution: '0.0001 mm',
          accuracySpec: '+/-0.0005 mm',
          calibrationRequired: true,
          calibrationIntervalDays: 365,
          calibrationWorkflowMode: 'INTERNAL_CALIBRATION',
          acceptanceCriteria: '+/-0.0005 mm',
        },
      }),
    );
    expect(eqRes.status).toBe(201);
    const eqId = ((await eqRes.json()) as { data: { id: string } }).data.id;

    const reqRes = await callRoute(
      calReqPost,
      buildRequest('/api/v1/calibrations/requests', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentId: eqId,
          workflowMode: 'INTERNAL_CALIBRATION',
          acceptanceRequirements: 'ISO 3650 Grade 0 verification',
        },
      }),
    );
    expect(reqRes.status).toBe(201);
    const reqId = ((await reqRes.json()) as { data: { id: string } }).data.id;

    for (const stage of ['REQUEST_REVIEWED', 'EQUIPMENT_PREPARED', 'DISPATCHED_OR_IN_LAB']) {
      expect(
        (
          await callRoute(
            calReqAdvPost,
            buildRequest(`/api/v1/calibrations/requests/${reqId}/advance`, {
              method: 'POST',
              actor: qaEngineer,
              body: { targetStage: stage },
            }),
            { id: reqId },
          )
        ).status,
      ).toBe(200);
    }

    // F-020: Recording a calibration while DISPATCHED_OR_IN_LAB auto-advances stage to CALIBRATION_PERFORMED.
    const cal1Res = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqId}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-12-28',
          result: 'PASS',
          performedByType: 'INTERNAL',
          performedByName: qaEngineer.fullName,
          calibrationRequestId: reqId,
          temperatureC: 20.0,
          humidityPct: 45,
        },
      }),
      { id: eqId },
    );
    expect(cal1Res.status).toBe(201);
    const cal1Id = ((await cal1Res.json()) as { data: { id: string } }).data.id;

    const reqListAfterRecord = (await (
      await callRoute(
        calReqListGet,
        buildRequest('/api/v1/calibrations/requests', { actor: qaEngineer }),
      )
    ).json()) as {
      data: Array<{
        id: string;
        currentStage: string;
        effectiveCalibrationRecordId: string | null;
      }>;
    };
    const matchedAfterRecord = reqListAfterRecord.data.find((r) => r.id === reqId);
    expect(matchedAfterRecord?.currentStage).toBe('CALIBRATION_PERFORMED');
    expect(matchedAfterRecord?.effectiveCalibrationRecordId).toBe(cal1Id);

    const qaManagerSuperseder = await createTestActor('QA_MANAGER', {
      departmentId: deptAId,
      reauthenticated: true,
    });

    // Superseding cal1 updates effectiveCalibrationRecordId to cal2.
    const cal2Res = await callRoute(
      calSupPost,
      buildRequest(`/api/v1/calibrations/${cal1Id}/supersede`, {
        method: 'POST',
        actor: qaManagerSuperseder,
        body: {
          performedOn: '2026-12-28',
          result: 'PASS',
          performedByType: 'INTERNAL',
          performedByName: qaManagerSuperseder.fullName,
          temperatureC: 20.0,
          humidityPct: 45,
          asLeftNotes: 'Corrected ambient pressure compensation coefficient',
        },
      }),
      { id: cal1Id },
    );
    expect(cal2Res.status).toBe(201);
    const cal2Id = ((await cal2Res.json()) as { data: { id: string } }).data.id;

    const reqListAfterSupersede = (await (
      await callRoute(
        calReqListGet,
        buildRequest('/api/v1/calibrations/requests', { actor: qaEngineer }),
      )
    ).json()) as {
      data: Array<{
        id: string;
        effectiveCalibrationRecordId: string | null;
        isRecordSuperseded: boolean;
      }>;
    };
    const matchedAfterSupersede = reqListAfterSupersede.data.find((r) => r.id === reqId);
    expect(matchedAfterSupersede?.effectiveCalibrationRecordId).toBe(cal2Id);
    expect(matchedAfterSupersede?.isRecordSuperseded).toBe(true);

    // Record observation + verified traceability + conformity on cal2, then complete approval.
    expect(
      (
        await callRoute(
          obsPost,
          buildRequest(`/api/v1/calibrations/${cal2Id}/observations`, {
            method: 'POST',
            actor: qaEngineer,
            body: {
              pointLabel: '25 mm',
              nominalValue: 25,
              measuredValue: 25.0001,
              unit: 'mm',
              toleranceMin: 24.9995,
              toleranceMax: 25.0005,
              expandedUncertainty: 0.0001,
              passed: true,
            },
          }),
          { id: cal2Id },
        )
      ).status,
    ).toBe(201);

    const supRes = await callRoute(
      supPost,
      buildRequest('/api/v1/suppliers', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          code: `P3S-${uniqueSuffix('s').slice(-6).toUpperCase()}`,
          name: 'Phase3 Reference Lab',
          accreditationBody: 'ISO17025',
          accreditationNumber: 'LAB-P3-99',
          accreditedUntil: '2029-01-01',
        },
      }),
    );
    expect(supRes.status, 'supRes').toBe(201);
    const supId = ((await supRes.json()) as { data: { id: string } }).data.id;
    const scopeRes = await callRoute(
      supScopesPost,
      buildRequest(`/api/v1/suppliers/${supId}/scopes`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          quantityMeasured: 'Length',
          instrumentCategory: 'Dimensional',
          minRange: 0,
          maxRange: 100,
          unit: 'mm',
          cmcUncertainty: '0.00008 mm',
          verifiedOn: '2026-12-01',
        },
      }),
      { id: supId },
    );
    expect(scopeRes.status, 'scopeRes').toBe(201);
    const qualRes = await callRoute(
      supQualPost,
      buildRequest(`/api/v1/suppliers/${supId}/qualify`, {
        method: 'POST',
        actor: qaManagerReviewer,
        body: { qualificationStatus: 'QUALIFIED' },
      }),
      { id: supId },
    );
    expect(qualRes.status, 'qualRes').toBe(200);
    const refRes = await callRoute(
      refStdPost,
      buildRequest('/api/v1/traceability/reference-standards', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          standardCode: `P3RS-${uniqueSuffix('r').slice(-6).toUpperCase()}`,
          name: 'Primary Laser Interferometer',
          manufacturer: 'Renishaw',
          serialNumber: uniqueSuffix('rs'),
          parameter: 'Length',
          measurementRange: '0-1000 mm',
          calibrationCertNumber: `CERT-P3-${uniqueSuffix('c').slice(-5).toUpperCase()}`,
          expiresOn: '2029-01-01',
          nmiTraceabilityRef: 'BIPM-SI-Length',
        },
      }),
    );
    expect(refRes.status, 'refRes').toBe(201);
    const refStdId = ((await refRes.json()) as { data: { id: string } }).data.id;
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n', 'ascii');
    const uploaded = await uploadCertificate(
      { id: qaEngineer.id, ipAddress: '127.0.0.1', requestId: uniqueSuffix('up') },
      {
        rawFilename: 'phase3-traceability.pdf',
        bytes: pdf,
        declaredMimeType: 'application/pdf',
        equipmentId: eqId,
      },
    );
    const linkRes = await callRoute(
      traceLinkPost,
      buildRequest('/api/v1/traceability/links', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentId: eqId,
          calibrationRecordId: cal2Id,
          providerId: supId,
          referenceStandardId: refStdId,
          certificateId: uploaded.certificate.id,
          siEvidenceRef: 'SI metre unbroken chain',
        },
      }),
    );
    expect(linkRes.status, 'linkRes').toBe(201);
    const linkId = ((await linkRes.json()) as { data: { id: string } }).data.id;
    const verifyRes = await callRoute(
      traceLinkVerifyPost,
      buildRequest(`/api/v1/traceability/links/${linkId}/verify`, {
        method: 'POST',
        actor: qaManagerReviewer,
      }),
      { id: linkId },
    );
    expect(verifyRes.status, 'verifyRes').toBe(200);

    expect(
      (
        await callRoute(
          conformityPost,
          buildRequest('/api/v1/conformity-evaluations', {
            method: 'POST',
            actor: qaManagerReviewer,
            body: {
              calibrationRecordId: cal2Id,
              decisionRule: 'SIMPLE_ACCEPTANCE',
              measuredValue: 25.0001,
              unit: 'mm',
              lowerLimit: 24.9995,
              upperLimit: 25.0005,
              expandedUncertainty: 0.0001,
            },
          }),
        )
      ).status,
    ).toBe(201);

    for (const [stage, actor] of [
      ['TECHNICAL_REVIEWED', qaManagerReviewer],
      ['ACCEPTANCE_EVALUATED', qaEngineer],
      ['APPROVED', adminApprover],
    ] as const) {
      expect(
        (
          await callRoute(
            calReqAdvPost,
            buildRequest(`/api/v1/calibrations/requests/${reqId}/advance`, {
              method: 'POST',
              actor,
              body: { targetStage: stage, notes: 'Verified against acceptance criteria' },
            }),
            { id: reqId },
          )
        ).status,
      ).toBe(200);
    }

    // F-020: Once APPROVED, linking a new calibration record to the request is blocked (409).
    const postApproveLink = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqId}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-12-28',
          result: 'PASS',
          performedByType: 'INTERNAL',
          performedByName: qaEngineer.fullName,
          calibrationRequestId: reqId,
        },
      }),
      { id: eqId },
    );
    expect(postApproveLink.status).toBe(409);

    // F-014: Issue certificate revision 1, verify snapshot & PDF hashes, then directly reissue from ISSUED.
    const certNum = `P3-CERT-${uniqueSuffix('n').slice(-6).toUpperCase()}`;
    const draft1Res = await callRoute(
      genCertPost,
      buildRequest('/api/v1/generated-certificates', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          calibrationRecordId: cal2Id,
          certificateNumber: certNum,
          includeConformityStatement: true,
        },
      }),
    );
    expect(draft1Res.status, JSON.stringify(await draft1Res.clone().json())).toBe(201);
    const draft1 = (await draft1Res.json()) as { data: { id: string } };
    const cert1Id = draft1.data.id;

    expect(
      (
        await callRoute(
          genCertReviewPost,
          buildRequest(`/api/v1/generated-certificates/${cert1Id}/review`, {
            method: 'POST',
            actor: qaManagerReviewer,
            body: { notes: 'Reviewed' },
          }),
          { id: cert1Id },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await callRoute(
          genCertApprovePost,
          buildRequest(`/api/v1/generated-certificates/${cert1Id}/approve`, {
            method: 'POST',
            actor: adminApprover,
            body: { notes: 'Approved' },
          }),
          { id: cert1Id },
        )
      ).status,
    ).toBe(200);
    const issue1 = await callRoute(
      genCertIssuePost,
      buildRequest(`/api/v1/generated-certificates/${cert1Id}/issue`, {
        method: 'POST',
        actor: superAdminIssuer,
      }),
      { id: cert1Id },
    );
    expect(issue1.status).toBe(200);

    const integrity1 = await verifyGeneratedCertificateIntegrity(cert1Id);
    expect(integrity1.snapshotIntegrityValid).toBe(true);
    expect(integrity1.pdfIntegrityValid).toBe(true);

    // Reissue directly from ISSUED without false 409 duplicate certificateNumber error.
    const reissueRes = await callRoute(
      genCertPost,
      buildRequest('/api/v1/generated-certificates', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          calibrationRecordId: cal2Id,
          certificateNumber: certNum,
          supersedesCertificateId: cert1Id,
          reissueReason: 'Added ISO 3650 customer tolerance class reference',
          includeConformityStatement: true,
        },
      }),
    );
    expect(reissueRes.status).toBe(201);
    const reissueData = (
      (await reissueRes.json()) as {
        data: { id: string; revision: number; certificateNumber: string };
      }
    ).data;
    expect(reissueData.revision).toBe(2);
    expect(reissueData.certificateNumber).toBe(certNum);

    const oldAfterReissue = (await (
      await callRoute(
        genCertGet,
        buildRequest(`/api/v1/generated-certificates/${cert1Id}`, { actor: qaManagerReviewer }),
        { id: cert1Id },
      )
    ).json()) as { data: { status: string } };
    expect(oldAfterReissue.data.status).toBe('SUPERSEDED');
  });

  it('F-025: exposes and updates approval policy governance toggles via /api/v1/admin/settings', async () => {
    const patchRes = await callRoute(
      settingsPatch,
      buildRequest('/api/v1/admin/settings', {
        method: 'PATCH',
        actor: superAdminIssuer,
        body: {
          requireCompetencyForApproval: true,
          requireMfaForApproval: true,
        },
      }),
    );
    expect(patchRes.status).toBe(200);

    const getRes = await callRoute(
      settingsGet,
      buildRequest('/api/v1/admin/settings', { actor: superAdminIssuer }),
    );
    expect(getRes.status).toBe(200);
    const settings = (
      (await getRes.json()) as {
        data: { requireCompetencyForApproval: boolean; requireMfaForApproval: boolean };
      }
    ).data;
    expect(settings.requireCompetencyForApproval).toBe(true);
    expect(settings.requireMfaForApproval).toBe(true);
  });
});
