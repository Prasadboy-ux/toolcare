import { beforeAll, describe, expect, it } from 'vitest';
import { POST as eqPost } from '@/app/api/v1/equipment/route';
import { POST as eqCalPost } from '@/app/api/v1/equipment/[id]/calibrations/route';
import { GET as summaryGet } from '@/app/api/v1/dashboard/summary/route';
import { GET as trendsGet } from '@/app/api/v1/dashboard/trends/route';
import { GET as deptsGet } from '@/app/api/v1/dashboard/departments/route';
import { GET as dueCsvGet } from '@/app/api/v1/calibrations/due/export.csv/route';
import { POST as deptPost } from '@/app/api/v1/departments/route';
import { POST as locPost } from '@/app/api/v1/locations/route';
import { POST as catPost } from '@/app/api/v1/categories/route';
import { getDb } from '@/server/db';
import { getDashboardSummary } from '@/server/dashboard-service';
import {
  buildRequest,
  callRoute,
  createTestActor,
  ensureTestRbacSeeded,
  uniqueSuffix,
  type TestActor,
} from '@/test/helpers';

describe('P8 dashboard KPIs and exports (AC-DSH-01..03)', () => {
  let qaManager: TestActor;
  let qaEngineer: TestActor;
  let viewer: TestActor;
  let technician: TestActor;

  beforeAll(async () => {
    await ensureTestRbacSeeded();
    qaManager = await createTestActor('QA_MANAGER');
    qaEngineer = await createTestActor('QA_ENGINEER');
    viewer = await createTestActor('VIEWER');
    technician = await createTestActor('TECHNICIAN');
  });

  it('AC-DSH-02 & AC-DSH-03: empty DB shows zero counts and null compliancePct (n/a)', async () => {
    // Soft-delete equipment rows left by earlier test files in this shared test run.
    await getDb().equipment.updateMany({
      where: { deletedAt: null },
      data: { deletedAt: new Date() },
    });
    const emptySummary = await getDashboardSummary({ includeAdminMetrics: false });
    expect(emptySummary.totalEquipment).toBe(0);
    expect(emptySummary.availableCount).toBe(0);
    expect(emptySummary.dueSoonCount).toBe(0);
    expect(emptySummary.overdueCount).toBe(0);
    expect(emptySummary.outOfServiceCount).toBe(0);
    expect(emptySummary.compliancePct).toBeNull();
    expect(emptySummary.upcomingDue).toEqual([]);
  });

  it('AC-DSH-01: KPIs match direct SQL counts after adding equipment and calibrations', async () => {
    const d = (
      (await (
        await callRoute(
          deptPost,
          buildRequest('/api/v1/departments', {
            method: 'POST',
            actor: qaManager,
            body: { code: `DD8-${uniqueSuffix('d').slice(-5).toUpperCase()}`, name: 'Dash Dept' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    const l = (
      (await (
        await callRoute(
          locPost,
          buildRequest('/api/v1/locations', {
            method: 'POST',
            actor: qaManager,
            body: { code: `DL8-${uniqueSuffix('l').slice(-5).toUpperCase()}`, name: 'Dash Loc' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    const c = (
      (await (
        await callRoute(
          catPost,
          buildRequest('/api/v1/categories', {
            method: 'POST',
            actor: qaManager,
            body: { code: `DC8-${uniqueSuffix('c').slice(-5).toUpperCase()}`, name: 'Dash Cat' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;

    // 1 healthy PASS instrument + 1 FAIL OUT_OF_SERVICE instrument
    const eq1 = (
      (await (
        await callRoute(
          eqPost,
          buildRequest('/api/v1/equipment', {
            method: 'POST',
            actor: qaEngineer,
            body: {
              equipmentCode: `DSH-1-${uniqueSuffix('e').slice(-5).toUpperCase()}`,
              name: 'Healthy Caliper',
              categoryId: c,
              manufacturer: 'Mitutoyo',
              model: 'M1',
              serialNumber: uniqueSuffix('sn'),
              departmentId: d,
              locationId: l,
              calibrationRequired: true,
              calibrationIntervalDays: 365,
              acceptanceCriteria: '+/- 0.02 mm',
            },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;

    await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eq1}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-12-26',
          result: 'PASS',
          performedByType: 'INTERNAL',
          performedByName: 'QA Engineer',
        },
      }),
      { id: eq1 },
    );

    const eq2 = (
      (await (
        await callRoute(
          eqPost,
          buildRequest('/api/v1/equipment', {
            method: 'POST',
            actor: qaEngineer,
            body: {
              equipmentCode: `DSH-2-${uniqueSuffix('e').slice(-5).toUpperCase()}`,
              name: 'Failed Micrometer',
              categoryId: c,
              manufacturer: 'Mitutoyo',
              model: 'M2',
              serialNumber: uniqueSuffix('sn'),
              departmentId: d,
              locationId: l,
              calibrationRequired: true,
              calibrationIntervalDays: 365,
              acceptanceCriteria: '+/- 0.005 mm',
            },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;

    await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eq2}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-12-26',
          result: 'FAIL',
          performedByType: 'INTERNAL',
          performedByName: 'QA Engineer',
        },
      }),
      { id: eq2 },
    );

    const db = getDb();
    const sqlTotal = await db.equipment.count({ where: { deletedAt: null } });
    const sqlOut = await db.equipment.count({
      where: { deletedAt: null, currentStatus: 'OUT_OF_SERVICE' },
    });

    const summaryRes = await callRoute(
      summaryGet,
      buildRequest('/api/v1/dashboard/summary', { actor: viewer }),
    );
    expect(summaryRes.status).toBe(200);
    const summary = (
      (await summaryRes.json()) as {
        data: { totalEquipment: number; outOfServiceCount: number; compliancePct: number | null };
      }
    ).data;
    expect(summary.totalEquipment).toBe(sqlTotal);
    expect(summary.outOfServiceCount).toBe(sqlOut);
    expect(summary.compliancePct).toBe(50);

    expect(
      (
        await callRoute(
          trendsGet,
          buildRequest('/api/v1/dashboard/trends?months=12', { actor: viewer }),
        )
      ).status,
    ).toBe(200);
    expect(
      (await callRoute(deptsGet, buildRequest('/api/v1/dashboard/departments', { actor: viewer })))
        .status,
    ).toBe(200);

    // Export due CSV: VIEWER allowed, TECHNICIAN denied (C-02).
    expect(
      (
        await callRoute(
          dueCsvGet,
          buildRequest('/api/v1/calibrations/due/export.csv', { actor: viewer }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await callRoute(
          dueCsvGet,
          buildRequest('/api/v1/calibrations/due/export.csv', { actor: technician }),
        )
      ).status,
    ).toBe(403);
  });
});
