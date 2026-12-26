import { beforeAll, describe, expect, it } from 'vitest';
import { POST as eqPost } from '@/app/api/v1/equipment/route';
import { DELETE as eqDelete, GET as eqGet } from '@/app/api/v1/equipment/[id]/route';
import { GET as eqMntGet, POST as eqMntPost } from '@/app/api/v1/equipment/[id]/maintenance/route';
import { GET as mntGet, PATCH as mntPatch } from '@/app/api/v1/maintenance/[id]/route';
import { POST as mntCompletePost } from '@/app/api/v1/maintenance/[id]/complete/route';
import { POST as deptPost } from '@/app/api/v1/departments/route';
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

describe('P6 maintenance acceptance criteria (AC-MNT-01..03)', () => {
  let qaManager: TestActor;
  let technician: TestActor;
  let viewer: TestActor;
  let departmentId: string;
  let locationId: string;
  let categoryId: string;

  async function makeEquipment(label: string): Promise<string> {
    const res = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: qaManager,
        body: {
          equipmentCode: `MNT-${label}-${uniqueSuffix('e').slice(-5).toUpperCase()}`,
          name: `Maintenance Instrument ${label}`,
          categoryId,
          manufacturer: 'Mitutoyo',
          model: 'M1',
          serialNumber: uniqueSuffix('sn'),
          departmentId,
          locationId,
          calibrationRequired: false,
          acceptanceCriteria: 'Visual check',
        },
      }),
    );
    expect(res.status).toBe(201);
    return ((await res.json()) as { data: { id: string } }).data.id;
  }

  beforeAll(async () => {
    await ensureTestRbacSeeded();
    qaManager = await createTestActor('QA_MANAGER');
    technician = await createTestActor('TECHNICIAN');
    viewer = await createTestActor('VIEWER');

    departmentId = (
      (await (
        await callRoute(
          deptPost,
          buildRequest('/api/v1/departments', {
            method: 'POST',
            actor: qaManager,
            body: { code: `MD-${uniqueSuffix('d').slice(-6).toUpperCase()}`, name: 'Mnt Dept' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    locationId = (
      (await (
        await callRoute(
          locPost,
          buildRequest('/api/v1/locations', {
            method: 'POST',
            actor: qaManager,
            body: { code: `ML-${uniqueSuffix('l').slice(-6).toUpperCase()}`, name: 'Mnt Loc' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    categoryId = (
      (await (
        await callRoute(
          catPost,
          buildRequest('/api/v1/categories', {
            method: 'POST',
            actor: qaManager,
            body: { code: `MC-${uniqueSuffix('c').slice(-6).toUpperCase()}`, name: 'Mnt Cat' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
  });

  it('AC-MNT-01/02/03: corrective sets UNDER_MAINTENANCE, preventive does not, completed record locked', async () => {
    const eqId = await makeEquipment('CORR');

    // VIEWER cannot create maintenance.
    expect(
      (
        await callRoute(
          eqMntPost,
          buildRequest(`/api/v1/equipment/${eqId}/maintenance`, {
            method: 'POST',
            actor: viewer,
            body: {
              maintenanceType: 'CORRECTIVE',
              title: 'Denied',
              description: 'Viewer denied',
              performedByName: 'Viewer',
              startedOn: '2026-12-26',
            },
          }),
          { id: eqId },
        )
      ).status,
    ).toBe(403);

    // AC-MNT-03: preventive maintenance leaves status AVAILABLE.
    const prevRes = await callRoute(
      eqMntPost,
      buildRequest(`/api/v1/equipment/${eqId}/maintenance`, {
        method: 'POST',
        actor: technician,
        body: {
          maintenanceType: 'PREVENTIVE',
          title: 'Scheduled cleaning',
          description: 'Clean anvil faces',
          performedByName: 'Demo Technician',
          startedOn: '2026-12-26',
        },
      }),
      { id: eqId },
    );
    expect(prevRes.status).toBe(201);
    const prevId = ((await prevRes.json()) as { data: { id: string } }).data.id;
    expect(
      (
        (await (
          await callRoute(eqGet, buildRequest(`/api/v1/equipment/${eqId}`, { actor: viewer }), {
            id: eqId,
          })
        ).json()) as { data: { currentStatus: string } }
      ).data.currentStatus,
    ).toBe('AVAILABLE');

    // Equipment soft-delete blocked while maintenance record is OPEN.
    expect(
      (
        await callRoute(
          eqDelete,
          buildRequest(`/api/v1/equipment/${eqId}`, { method: 'DELETE', actor: qaManager }),
          { id: eqId },
        )
      ).status,
    ).toBe(409);

    // Complete preventive record.
    expect(
      (
        await callRoute(
          mntCompletePost,
          buildRequest(`/api/v1/maintenance/${prevId}/complete`, {
            method: 'POST',
            actor: technician,
            body: { completedOn: '2026-12-26', findings: 'Clean' },
          }),
          { id: prevId },
        )
      ).status,
    ).toBe(200);

    // AC-MNT-02: COMPLETED record cannot be edited (409 CONFLICT).
    const editCompleted = await callRoute(
      mntPatch,
      buildRequest(`/api/v1/maintenance/${prevId}`, {
        method: 'PATCH',
        actor: technician,
        body: { findings: 'Attempted edit' },
      }),
      { id: prevId },
    );
    expect(editCompleted.status).toBe(409);

    // AC-MNT-01: open corrective maintenance sets UNDER_MAINTENANCE.
    const corrRes = await callRoute(
      eqMntPost,
      buildRequest(`/api/v1/equipment/${eqId}/maintenance`, {
        method: 'POST',
        actor: technician,
        body: {
          maintenanceType: 'CORRECTIVE',
          title: 'Replace battery cover',
          description: 'Cover latch cracked',
          performedByName: 'Demo Technician',
          startedOn: '2026-12-26',
        },
      }),
      { id: eqId },
    );
    expect(corrRes.status).toBe(201);
    const corrId = ((await corrRes.json()) as { data: { id: string } }).data.id;
    expect(
      (
        (await (
          await callRoute(eqGet, buildRequest(`/api/v1/equipment/${eqId}`, { actor: viewer }), {
            id: eqId,
          })
        ).json()) as { data: { currentStatus: string } }
      ).data.currentStatus,
    ).toBe('UNDER_MAINTENANCE');

    // List & detail read OK for viewer.
    expect(
      (
        await callRoute(
          eqMntGet,
          buildRequest(`/api/v1/equipment/${eqId}/maintenance`, { actor: viewer }),
          { id: eqId },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await callRoute(mntGet, buildRequest(`/api/v1/maintenance/${corrId}`, { actor: viewer }), {
          id: corrId,
        })
      ).status,
    ).toBe(200);

    // Complete corrective record restores status to AVAILABLE.
    expect(
      (
        await callRoute(
          mntCompletePost,
          buildRequest(`/api/v1/maintenance/${corrId}/complete`, {
            method: 'POST',
            actor: technician,
            body: { completedOn: '2026-12-26', findings: 'Latch replaced' },
          }),
          { id: corrId },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        (await (
          await callRoute(eqGet, buildRequest(`/api/v1/equipment/${eqId}`, { actor: viewer }), {
            id: eqId,
          })
        ).json()) as { data: { currentStatus: string } }
      ).data.currentStatus,
    ).toBe('AVAILABLE');
  });
});
