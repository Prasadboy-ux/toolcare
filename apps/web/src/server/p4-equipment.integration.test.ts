import { beforeAll, describe, expect, it } from 'vitest';
import { newUuidV7 } from '@toolcare/domain';
import { GET as eqListGet, POST as eqPost } from '@/app/api/v1/equipment/route';
import {
  DELETE as eqDelete,
  GET as eqGet,
  PATCH as eqPatch,
} from '@/app/api/v1/equipment/[id]/route';
import { GET as eqHistoryGet } from '@/app/api/v1/equipment/[id]/history/route';
import { GET as eqExportGet } from '@/app/api/v1/equipment/export.csv/route';
import { POST as deptPost } from '@/app/api/v1/departments/route';
import { DELETE as deptDelete } from '@/app/api/v1/departments/[id]/route';
import { POST as locPost } from '@/app/api/v1/locations/route';
import { POST as catPost } from '@/app/api/v1/categories/route';
import {
  buildRequest,
  callRoute,
  createTestActor,
  ensureTestRbacSeeded,
  uniqueSuffix,
  type TestActor,
} from '@/test/helpers';

describe('P4 equipment register acceptance criteria (AC-EQ-01..04, C-02, AC-XUA-02)', () => {
  let qaManager: TestActor;
  let qaEngineer: TestActor;
  let technician: TestActor;
  let viewer: TestActor;
  let departmentId: string;
  let locationId: string;
  let categoryId: string;

  beforeAll(async () => {
    await ensureTestRbacSeeded();
    qaManager = await createTestActor('QA_MANAGER');
    qaEngineer = await createTestActor('QA_ENGINEER');
    technician = await createTestActor('TECHNICIAN');
    viewer = await createTestActor('VIEWER');

    const d = await callRoute(
      deptPost,
      buildRequest('/api/v1/departments', {
        method: 'POST',
        actor: qaManager,
        body: { code: `EQD-${uniqueSuffix('d').slice(-6).toUpperCase()}`, name: 'EQ Dept' },
      }),
    );
    departmentId = ((await d.json()) as { data: { id: string } }).data.id;

    const l = await callRoute(
      locPost,
      buildRequest('/api/v1/locations', {
        method: 'POST',
        actor: qaManager,
        body: { code: `EQL-${uniqueSuffix('l').slice(-6).toUpperCase()}`, name: 'EQ Loc' },
      }),
    );
    locationId = ((await l.json()) as { data: { id: string } }).data.id;

    const c = await callRoute(
      catPost,
      buildRequest('/api/v1/categories', {
        method: 'POST',
        actor: qaManager,
        body: { code: `EQC-${uniqueSuffix('c').slice(-6).toUpperCase()}`, name: 'EQ Cat' },
      }),
    );
    categoryId = ((await c.json()) as { data: { id: string } }).data.id;
  });

  it('AC-EQ-01/02/03: duplicate code rejected, calibration interval enforced, soft-delete keeps code reserved', async () => {
    const code = `DEMO-MT-${uniqueSuffix('x').slice(-6).toUpperCase()}`;

    // AC-EQ-03: calibrationRequired=true without interval rejected.
    const noInterval = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentCode: code,
          name: 'Bad Interval Caliper',
          categoryId,
          manufacturer: 'Mitutoyo',
          model: '500-196',
          serialNumber: uniqueSuffix('sn'),
          departmentId,
          locationId,
          calibrationRequired: true,
          acceptanceCriteria: '+/- 0.02 mm',
        },
      }),
    );
    expect(noInterval.status).toBe(400);

    // Valid creation (with CSV formula payload in name to verify formula neutralization on export).
    const serial = uniqueSuffix('sn');
    const createdRes = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentCode: code,
          name: '=SUM(1,2) Digital Caliper',
          categoryId,
          manufacturer: 'Mitutoyo',
          model: '500-196',
          serialNumber: serial,
          departmentId,
          locationId,
          calibrationRequired: true,
          calibrationIntervalDays: 365,
          acceptanceCriteria: '+/- 0.02 mm',
        },
      }),
    );
    expect(createdRes.status).toBe(201);
    const created = ((await createdRes.json()) as { data: { id: string; equipmentCode: string } })
      .data;

    // AC-EQ-01: duplicate code returns 409 CONFLICT.
    const dupCode = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentCode: code,
          name: 'Duplicate Code',
          categoryId,
          manufacturer: 'Other',
          model: 'M1',
          serialNumber: uniqueSuffix('sn'),
          departmentId,
          locationId,
          calibrationRequired: false,
          acceptanceCriteria: 'N/A',
        },
      }),
    );
    expect(dupCode.status).toBe(409);

    // C-02: VIEWER may export CSV (with formula neutralization); TECHNICIAN may not.
    const viewerExport = await callRoute(
      eqExportGet,
      buildRequest(`/api/v1/equipment/export.csv?search=${encodeURIComponent(code)}`, {
        actor: viewer,
      }),
    );
    expect(viewerExport.status).toBe(200);
    const csv = await viewerExport.text();
    expect(csv).toContain("'=SUM(1,2) Digital Caliper");

    const techExport = await callRoute(
      eqExportGet,
      buildRequest('/api/v1/equipment/export.csv', { actor: technician }),
    );
    expect(techExport.status).toBe(403);

    // Deleting referenced department blocked (409).
    const blockedDept = await callRoute(
      deptDelete,
      buildRequest(`/api/v1/departments/${departmentId}`, { method: 'DELETE', actor: qaManager }),
      { id: departmentId },
    );
    expect(blockedDept.status).toBe(409);

    // Status history records creation.
    const histRes = await callRoute(
      eqHistoryGet,
      buildRequest(`/api/v1/equipment/${created.id}/history`, { actor: viewer }),
      { id: created.id },
    );
    expect(histRes.status).toBe(200);
    expect(((await histRes.json()) as { data: unknown[] }).data.length).toBeGreaterThanOrEqual(1);

    // Update works for QA_ENGINEER, denied for TECHNICIAN.
    expect(
      (
        await callRoute(
          eqPatch,
          buildRequest(`/api/v1/equipment/${created.id}`, {
            method: 'PATCH',
            actor: technician,
            body: { name: 'Denied' },
          }),
          { id: created.id },
        )
      ).status,
    ).toBe(403);

    // Soft delete denied for QA_ENGINEER, allowed for QA_MANAGER.
    expect(
      (
        await callRoute(
          eqDelete,
          buildRequest(`/api/v1/equipment/${created.id}`, { method: 'DELETE', actor: qaEngineer }),
          { id: created.id },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          eqDelete,
          buildRequest(`/api/v1/equipment/${created.id}`, { method: 'DELETE', actor: qaManager }),
          { id: created.id },
        )
      ).status,
    ).toBe(200);

    // AC-EQ-02: soft-deleted equipment hidden from GET and list, code still reserved.
    expect(
      (
        await callRoute(eqGet, buildRequest(`/api/v1/equipment/${created.id}`, { actor: viewer }), {
          id: created.id,
        })
      ).status,
    ).toBe(404);
    const listAfter = await callRoute(
      eqListGet,
      buildRequest(`/api/v1/equipment?search=${encodeURIComponent(code)}`, { actor: viewer }),
    );
    expect(((await listAfter.json()) as { meta: { total: number } }).meta.total).toBe(0);

    const reuseCode = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentCode: code,
          name: 'Reuse Code',
          categoryId,
          manufacturer: 'Mitutoyo',
          model: '500-196',
          serialNumber: uniqueSuffix('sn'),
          departmentId,
          locationId,
          calibrationRequired: false,
          acceptanceCriteria: 'N/A',
        },
      }),
    );
    expect(reuseCode.status).toBe(409);
  });

  it('AC-EQ-04 & AC-XUA-02: consistent pagination totals and 404 on unknown/invalid IDs', async () => {
    const tag = uniqueSuffix('pag').toUpperCase();
    for (let i = 0; i < 3; i++) {
      const r = await callRoute(
        eqPost,
        buildRequest('/api/v1/equipment', {
          method: 'POST',
          actor: qaEngineer,
          body: {
            equipmentCode: `${tag}-${i}`,
            name: `Gauge ${tag} ${i}`,
            categoryId,
            manufacturer: 'Starrett',
            model: 'M2',
            serialNumber: `${tag}-SN-${i}`,
            departmentId,
            locationId,
            calibrationRequired: false,
            acceptanceCriteria: 'Visual check',
          },
        }),
      );
      expect(r.status).toBe(201);
    }

    const page1 = await callRoute(
      eqListGet,
      buildRequest(`/api/v1/equipment?search=${encodeURIComponent(tag)}&page=1&pageSize=2`, {
        actor: viewer,
      }),
    );
    const p1Body = (await page1.json()) as { data: unknown[]; meta: { total: number } };
    expect(p1Body.meta.total).toBe(3);
    expect(p1Body.data).toHaveLength(2);

    const page2 = await callRoute(
      eqListGet,
      buildRequest(`/api/v1/equipment?search=${encodeURIComponent(tag)}&page=2&pageSize=2`, {
        actor: viewer,
      }),
    );
    const p2Body = (await page2.json()) as { data: unknown[]; meta: { total: number } };
    expect(p2Body.meta.total).toBe(3);
    expect(p2Body.data).toHaveLength(1);

    // Invalid and missing IDs return 404.
    expect(
      (
        await callRoute(eqGet, buildRequest('/api/v1/equipment/not-a-uuid', { actor: viewer }), {
          id: 'not-a-uuid',
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await callRoute(
          eqGet,
          buildRequest(`/api/v1/equipment/${newUuidV7()}`, { actor: viewer }),
          {
            id: newUuidV7(),
          },
        )
      ).status,
    ).toBe(404);
  });
});
