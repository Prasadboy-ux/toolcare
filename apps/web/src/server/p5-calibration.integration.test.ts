import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { POST as eqPost } from '@/app/api/v1/equipment/route';
import { GET as eqGet } from '@/app/api/v1/equipment/[id]/route';
import { GET as eqCalGet, POST as eqCalPost } from '@/app/api/v1/equipment/[id]/calibrations/route';
import {
  DELETE as calDelete,
  GET as calGet,
  PATCH as calPatch,
  PUT as calPut,
} from '@/app/api/v1/calibrations/[id]/route';
import { POST as calSupersedePost } from '@/app/api/v1/calibrations/[id]/supersede/route';
import { GET as invListGet } from '@/app/api/v1/investigations/route';
import { PATCH as invPatch } from '@/app/api/v1/investigations/[id]/route';
import { POST as invDecidePost } from '@/app/api/v1/investigations/[id]/decision/route';
import { POST as deptPost } from '@/app/api/v1/departments/route';
import { POST as locPost } from '@/app/api/v1/locations/route';
import { POST as catPost } from '@/app/api/v1/categories/route';
import { getDb } from '@/server/db';
import {
  buildRequest,
  callRoute,
  createTestActor,
  ensureTestRbacSeeded,
  uniqueSuffix,
  type TestActor,
} from '@/test/helpers';

function recordChecksum(row: object): string {
  return createHash('sha256').update(JSON.stringify(row)).digest('hex');
}

describe('P5 calibration & investigation acceptance criteria (AC-CAL-01..05, AC-CAL-07, C-01, AC-XUA-01)', () => {
  let qaManager: TestActor;
  let qaManagerNoReauth: TestActor;
  let qaEngineer: TestActor;
  let technician: TestActor;
  let departmentId: string;
  let locationId: string;
  let categoryId: string;

  async function makeEquipment(codeSuffix: string): Promise<string> {
    const res = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentCode: `CAL-${codeSuffix}-${uniqueSuffix('e').slice(-5).toUpperCase()}`,
          name: `Test Instrument ${codeSuffix}`,
          categoryId,
          manufacturer: 'Mitutoyo',
          model: '500-196',
          serialNumber: uniqueSuffix('sn'),
          departmentId,
          locationId,
          calibrationRequired: true,
          calibrationIntervalDays: 365,
          acceptanceCriteria: '+/- 0.02 mm',
        },
      }),
    );
    expect(res.status).toBe(201);
    return ((await res.json()) as { data: { id: string } }).data.id;
  }

  beforeAll(async () => {
    await ensureTestRbacSeeded();
    qaManager = await createTestActor('QA_MANAGER', { reauthenticated: true });
    qaManagerNoReauth = await createTestActor('QA_MANAGER', { reauthenticated: false });
    qaEngineer = await createTestActor('QA_ENGINEER');
    technician = await createTestActor('TECHNICIAN');

    const d = await callRoute(
      deptPost,
      buildRequest('/api/v1/departments', {
        method: 'POST',
        actor: qaManager,
        body: { code: `CD-${uniqueSuffix('d').slice(-6).toUpperCase()}`, name: 'Cal Dept' },
      }),
    );
    departmentId = ((await d.json()) as { data: { id: string } }).data.id;
    const l = await callRoute(
      locPost,
      buildRequest('/api/v1/locations', {
        method: 'POST',
        actor: qaManager,
        body: { code: `CL-${uniqueSuffix('l').slice(-6).toUpperCase()}`, name: 'Cal Loc' },
      }),
    );
    locationId = ((await l.json()) as { data: { id: string } }).data.id;
    const c = await callRoute(
      catPost,
      buildRequest('/api/v1/categories', {
        method: 'POST',
        actor: qaManager,
        body: { code: `CC-${uniqueSuffix('c').slice(-6).toUpperCase()}`, name: 'Cal Cat' },
      }),
    );
    categoryId = ((await c.json()) as { data: { id: string } }).data.id;
  });

  it('AC-CAL-01/04/05: PASS updates due date, PUT/PATCH/DELETE return 405, supersession keeps original unchanged', async () => {
    const eqId = await makeEquipment('PASS');

    // AC-XUA-01: TECHNICIAN cannot record calibration.
    expect(
      (
        await callRoute(
          eqCalPost,
          buildRequest(`/api/v1/equipment/${eqId}/calibrations`, {
            method: 'POST',
            actor: technician,
            body: {
              performedOn: '2026-12-26',
              result: 'PASS',
              performedByType: 'INTERNAL',
              performedByName: 'Tech',
            },
          }),
          { id: eqId },
        )
      ).status,
    ).toBe(403);

    const passRes = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqId}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-12-26',
          result: 'PASS',
          performedByType: 'INTERNAL',
          performedByName: 'Demo QA Engineer',
        },
      }),
      { id: eqId },
    );
    expect(passRes.status).toBe(201);
    const cal = ((await passRes.json()) as { data: { id: string; nextDueDate: string } }).data;
    expect(cal.nextDueDate).toBe('2027-12-26');

    const eqAfter = (
      (await (
        await callRoute(eqGet, buildRequest(`/api/v1/equipment/${eqId}`, { actor: qaEngineer }), {
          id: eqId,
        })
      ).json()) as {
        data: { lastCalibrationDate: string; nextDueDate: string; currentStatus: string };
      }
    ).data;
    expect(eqAfter.lastCalibrationDate).toBe('2026-12-26');
    expect(eqAfter.nextDueDate).toBe('2027-12-26');
    expect(eqAfter.currentStatus).toBe('AVAILABLE');

    // AC-CAL-04: PUT, PATCH, DELETE return 405 with Allow: GET.
    const putRes = await calPut(
      buildRequest(`/api/v1/calibrations/${cal.id}`, { method: 'PUT', actor: qaManager }),
    );
    expect(putRes.status).toBe(405);
    expect(putRes.headers.get('allow')).toBe('GET');
    const patchRes = await calPatch(
      buildRequest(`/api/v1/calibrations/${cal.id}`, { method: 'PATCH', actor: qaManager }),
    );
    expect(patchRes.status).toBe(405);
    expect(patchRes.headers.get('allow')).toBe('GET');
    const delRes = await calDelete(
      buildRequest(`/api/v1/calibrations/${cal.id}`, { method: 'DELETE', actor: qaManager }),
    );
    expect(delRes.status).toBe(405);
    expect(delRes.headers.get('allow')).toBe('GET');

    // AC-CAL-05: checksum compare before/after supersession.
    const originalBefore = await getDb().calibrationRecord.findUniqueOrThrow({
      where: { id: cal.id },
    });
    const beforeHash = recordChecksum(originalBefore);

    // QA_ENGINEER cannot supersede (calibration:correct = QA_MANAGER+).
    expect(
      (
        await callRoute(
          calSupersedePost,
          buildRequest(`/api/v1/calibrations/${cal.id}/supersede`, {
            method: 'POST',
            actor: qaEngineer,
            body: {
              performedOn: '2026-12-26',
              result: 'PASS',
              performedByType: 'INTERNAL',
              performedByName: 'Engineer',
            },
          }),
          { id: cal.id },
        )
      ).status,
    ).toBe(403);

    const supRes = await callRoute(
      calSupersedePost,
      buildRequest(`/api/v1/calibrations/${cal.id}/supersede`, {
        method: 'POST',
        actor: qaManager,
        body: {
          performedOn: '2026-12-26',
          nextDueDate: '2027-06-26',
          result: 'PASS',
          performedByType: 'EXTERNAL',
          performedByName: 'Demo External Calibration Lab',
        },
      }),
      { id: cal.id },
    );
    expect(supRes.status).toBe(201);

    const originalAfter = await getDb().calibrationRecord.findUniqueOrThrow({
      where: { id: cal.id },
    });
    expect(recordChecksum(originalAfter)).toBe(beforeHash);
    expect(
      (
        await callRoute(
          calGet,
          buildRequest(`/api/v1/calibrations/${cal.id}`, { actor: qaManager }),
          { id: cal.id },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await callRoute(
          eqCalGet,
          buildRequest(`/api/v1/equipment/${eqId}/calibrations`, { actor: qaManager }),
          { id: eqId },
        )
      ).status,
    ).toBe(200);
  });

  it('AC-CAL-02/03/07 & C-01: FAIL sets OUT_OF_SERVICE, CONDITIONAL opens investigation with restriction flag, release requires QA_MANAGER + reauth', async () => {
    const failEqId = await makeEquipment('FAIL');
    const failRes = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${failEqId}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-12-26',
          result: 'FAIL',
          performedByType: 'INTERNAL',
          performedByName: 'QA Engineer',
        },
      }),
      { id: failEqId },
    );
    expect(failRes.status).toBe(201);
    const failData = ((await failRes.json()) as { data: { id: string; investigationId: string } })
      .data;
    expect(failData.investigationId).toBeTruthy();

    const failEq = (
      (await (
        await callRoute(
          eqGet,
          buildRequest(`/api/v1/equipment/${failEqId}`, { actor: qaManager }),
          {
            id: failEqId,
          },
        )
      ).json()) as { data: { currentStatus: string } }
    ).data;
    expect(failEq.currentStatus).toBe('OUT_OF_SERVICE');

    // AC-XUA-01: TECHNICIAN cannot read investigations.
    expect(
      (await callRoute(invListGet, buildRequest('/api/v1/investigations', { actor: technician })))
        .status,
    ).toBe(403);

    // QA_ENGINEER may update investigation notes, cannot decide release (AC-CAL-07).
    expect(
      (
        await callRoute(
          invPatch,
          buildRequest(`/api/v1/investigations/${failData.investigationId}`, {
            method: 'PATCH',
            actor: qaEngineer,
            body: { rootCause: 'Drop impact observed' },
          }),
          { id: failData.investigationId },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await callRoute(
          invDecidePost,
          buildRequest(`/api/v1/investigations/${failData.investigationId}/decision`, {
            method: 'POST',
            actor: qaEngineer,
            body: { decision: 'RELEASE_UNRESTRICTED', decisionNotes: 'Attempt' },
          }),
          { id: failData.investigationId },
        )
      ).status,
    ).toBe(403);

    // QA_MANAGER without re-auth gets REAUTH_REQUIRED (403).
    const noReauth = await callRoute(
      invDecidePost,
      buildRequest(`/api/v1/investigations/${failData.investigationId}/decision`, {
        method: 'POST',
        actor: qaManagerNoReauth,
        body: { decision: 'RELEASE_UNRESTRICTED', decisionNotes: 'Reviewed' },
      }),
      { id: failData.investigationId },
    );
    expect(noReauth.status).toBe(403);
    expect(((await noReauth.json()) as { error: { code: string } }).error.code).toBe(
      'REAUTH_REQUIRED',
    );

    // QA_MANAGER with fresh re-auth releases cleanly.
    const releaseOk = await callRoute(
      invDecidePost,
      buildRequest(`/api/v1/investigations/${failData.investigationId}/decision`, {
        method: 'POST',
        actor: qaManager,
        body: { decision: 'RELEASE_UNRESTRICTED', decisionNotes: 'Verified after adjustment' },
      }),
      { id: failData.investigationId },
    );
    expect(releaseOk.status).toBe(200);
    const releasedEq = (
      (await (
        await callRoute(
          eqGet,
          buildRequest(`/api/v1/equipment/${failEqId}`, { actor: qaManager }),
          {
            id: failEqId,
          },
        )
      ).json()) as { data: { currentStatus: string } }
    ).data;
    expect(releasedEq.currentStatus).toBe('AVAILABLE');

    // AC-CAL-03 & C-01: CONDITIONAL without restriction rejected; with text opens investigation & sets restriction flag without OUT_OF_SERVICE.
    const condEqId = await makeEquipment('COND');
    expect(
      (
        await callRoute(
          eqCalPost,
          buildRequest(`/api/v1/equipment/${condEqId}/calibrations`, {
            method: 'POST',
            actor: qaEngineer,
            body: {
              performedOn: '2026-12-26',
              result: 'CONDITIONAL_RESTRICTED_USE',
              performedByType: 'INTERNAL',
              performedByName: 'QA Engineer',
            },
          }),
          { id: condEqId },
        )
      ).status,
    ).toBe(400);

    const condRes = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${condEqId}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-12-26',
          result: 'CONDITIONAL_RESTRICTED_USE',
          restrictionDescription: 'Range limited to 0-50 mm',
          performedByType: 'INTERNAL',
          performedByName: 'QA Engineer',
        },
      }),
      { id: condEqId },
    );
    expect(condRes.status).toBe(201);
    const condData = ((await condRes.json()) as { data: { investigationId: string } }).data;
    expect(condData.investigationId).toBeTruthy();

    const condEq = (
      (await (
        await callRoute(
          eqGet,
          buildRequest(`/api/v1/equipment/${condEqId}`, { actor: qaManager }),
          {
            id: condEqId,
          },
        )
      ).json()) as {
        data: { currentStatus: string; restrictedUse: boolean; restrictionText: string };
      }
    ).data;
    expect(condEq.currentStatus).toBe('AVAILABLE');
    expect(condEq.restrictedUse).toBe(true);
    expect(condEq.restrictionText).toBe('Range limited to 0-50 mm');
  });
});
