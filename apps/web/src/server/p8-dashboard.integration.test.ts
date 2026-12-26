import { beforeAll, describe, expect, it } from 'vitest';
import { computeNextDueDate, todayInTimeZone } from '@toolcare/domain';
import { GET as eqListGet, POST as eqPost } from '@/app/api/v1/equipment/route';
import { POST as eqCalPost } from '@/app/api/v1/equipment/[id]/calibrations/route';
import { POST as eqMntPost } from '@/app/api/v1/equipment/[id]/maintenance/route';
import { GET as summaryGet } from '@/app/api/v1/dashboard/summary/route';
import { GET as trendsGet } from '@/app/api/v1/dashboard/trends/route';
import { GET as deptsGet } from '@/app/api/v1/dashboard/departments/route';
import { GET as dueCsvGet } from '@/app/api/v1/calibrations/due/export.csv/route';
import { POST as deptPost } from '@/app/api/v1/departments/route';
import { POST as locPost } from '@/app/api/v1/locations/route';
import { POST as catPost } from '@/app/api/v1/categories/route';
import { getDb } from '@/server/db';
import {
  getCalibrationTrends,
  getDashboardSummary,
  getDepartmentSummary,
  type DashboardSummaryDto,
} from '@/server/dashboard-service';
import { getEnv } from '@/server/env';
import { isoToDateOnly } from '@/server/equipment-service';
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

  async function createMasterData(prefix: string) {
    const deptId = (
      (await (
        await callRoute(
          deptPost,
          buildRequest('/api/v1/departments', {
            method: 'POST',
            actor: qaManager,
            body: {
              code: `${prefix}D-${uniqueSuffix('d').slice(-5).toUpperCase()}`,
              name: `${prefix} Dept`,
            },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    const locationId = (
      (await (
        await callRoute(
          locPost,
          buildRequest('/api/v1/locations', {
            method: 'POST',
            actor: qaManager,
            body: {
              code: `${prefix}L-${uniqueSuffix('l').slice(-5).toUpperCase()}`,
              name: `${prefix} Loc`,
            },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    const categoryId = (
      (await (
        await callRoute(
          catPost,
          buildRequest('/api/v1/categories', {
            method: 'POST',
            actor: qaManager,
            body: {
              code: `${prefix}C-${uniqueSuffix('c').slice(-5).toUpperCase()}`,
              name: `${prefix} Cat`,
            },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    return { deptId, locationId, categoryId };
  }

  async function createEq(
    ids: { deptId: string; locationId: string; categoryId: string },
    label: string,
    calibrationRequired = true,
  ): Promise<string> {
    const res = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentCode: `D-${uniqueSuffix(label).slice(-8).toUpperCase()}`,
          name: `Dash ${label}`,
          categoryId: ids.categoryId,
          manufacturer: 'Mitutoyo',
          model: 'M1',
          serialNumber: uniqueSuffix('sn'),
          departmentId: ids.deptId,
          locationId: ids.locationId,
          calibrationRequired,
          ...(calibrationRequired ? { calibrationIntervalDays: 365 } : {}),
          acceptanceCriteria: '+/- 0.02 mm',
        },
      }),
    );
    expect(res.status).toBe(201);
    return ((await res.json()) as { data: { id: string } }).data.id;
  }

  it('AC-DSH-02 & AC-DSH-03: empty DB shows zero counts and null compliancePct (n/a)', async () => {
    await getDb().equipment.updateMany({
      where: { deletedAt: null },
      data: { deletedAt: new Date() },
    });
    const emptySummary = await getDashboardSummary({ includeAdminMetrics: false });
    expect(emptySummary.totalEquipment).toBe(0);
    expect(emptySummary.availableCount).toBe(0);
    expect(emptySummary.restrictedAvailableCount).toBe(0);
    expect(emptySummary.restrictedCount).toBe(0);
    expect(emptySummary.dueSoonCount).toBe(0);
    expect(emptySummary.overdueCount).toBe(0);
    expect(emptySummary.underMaintenanceCount).toBe(0);
    expect(emptySummary.outOfServiceCount).toBe(0);
    expect(emptySummary.compliancePct).toBeNull();
    expect(emptySummary.upcomingDue).toEqual([]);
    expect(emptySummary.statusDistribution.reduce((s, d) => s + d.count, 0)).toBe(0);

    const emptyTrends = await getCalibrationTrends(12);
    expect(emptyTrends).toHaveLength(12);
    expect(emptyTrends.every((t) => t.pass === 0 && t.fail === 0 && t.conditional === 0)).toBe(
      true,
    );
  });

  it('AC-DSH-01: verifies every KPI, distribution sum, read-time stale overdue, restricted+due-soon, soft-deleted trend exclusion, and drill-downs', async () => {
    const db = getDb();
    await db.equipment.updateMany({ where: { deletedAt: null }, data: { deletedAt: new Date() } });

    const todayIso = todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE);
    const in10Days = computeNextDueDate(todayIso, 10);
    const in100Days = computeNextDueDate(todayIso, 100);
    const past5Days = computeNextDueDate(todayIso, 1); // adjust below via DB date update
    const pastDate = new Date(isoToDateOnly(todayIso).getTime() - 5 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    expect(past5Days > todayIso).toBe(true);

    const ids = await createMasterData('DX');

    // 1. Plain AVAILABLE (PASS, due in 100 days)
    const eqAvail = await createEq(ids, 'av');
    await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqAvail}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: todayIso,
          nextDueDate: in100Days,
          result: 'PASS',
          performedByType: 'INTERNAL',
          performedByName: 'QA Engineer',
        },
      }),
      { id: eqAvail },
    );

    // 2. Non-calibration-required plain AVAILABLE
    await createEq(ids, 'nc', false);

    // 3. AVAILABLE + RESTRICTED (CONDITIONAL_RESTRICTED_USE, due in 100 days)
    const eqRestrictedAvail = await createEq(ids, 'ra');
    await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqRestrictedAvail}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: todayIso,
          nextDueDate: in100Days,
          result: 'CONDITIONAL_RESTRICTED_USE',
          restrictionDescription: 'Use 0-50 mm range only',
          performedByType: 'INTERNAL',
          performedByName: 'QA Engineer',
        },
      }),
      { id: eqRestrictedAvail },
    );

    // 4. CALIBRATION_DUE + RESTRICTED (tests no double-count in statusDistribution!)
    const eqRestrictedDue = await createEq(ids, 'rd');
    await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqRestrictedDue}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: todayIso,
          nextDueDate: in10Days,
          result: 'CONDITIONAL_RESTRICTED_USE',
          restrictionDescription: 'Interim check before use',
          performedByType: 'INTERNAL',
          performedByName: 'QA Engineer',
        },
      }),
      { id: eqRestrictedDue },
    );

    // 5. Stale stored AVAILABLE with past due date -> read-time OVERDUE
    const eqStaleOverdue = await createEq(ids, 'od');
    await db.equipment.update({
      where: { id: eqStaleOverdue },
      data: { currentStatus: 'AVAILABLE', nextDueDate: isoToDateOnly(pastDate) },
    });

    // 6. UNDER_MAINTENANCE (open CORRECTIVE maintenance)
    const eqMaint = await createEq(ids, 'mn');
    await callRoute(
      eqMntPost,
      buildRequest(`/api/v1/equipment/${eqMaint}/maintenance`, {
        method: 'POST',
        actor: technician,
        body: {
          maintenanceType: 'CORRECTIVE',
          title: 'Spindle repair',
          description: 'Replacing worn anvil',
          performedByName: 'Demo Technician',
          startedOn: todayIso,
        },
      }),
      { id: eqMaint },
    );

    // 7. OUT_OF_SERVICE (FAIL calibration)
    const eqOut = await createEq(ids, 'os');
    await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqOut}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: todayIso,
          nextDueDate: in100Days,
          result: 'FAIL',
          performedByType: 'INTERNAL',
          performedByName: 'QA Engineer',
        },
      }),
      { id: eqOut },
    );

    // 8. Soft-deleted equipment with PASS calibration (must NOT appear in KPIs or trends)
    const eqDeleted = await createEq(ids, 'dl');
    await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqDeleted}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: todayIso,
          nextDueDate: in100Days,
          result: 'PASS',
          performedByType: 'INTERNAL',
          performedByName: 'QA Engineer',
        },
      }),
      { id: eqDeleted },
    );
    await db.equipment.update({ where: { id: eqDeleted }, data: { deletedAt: new Date() } });

    const summaryRes = await callRoute(
      summaryGet,
      buildRequest('/api/v1/dashboard/summary', { actor: viewer }),
    );
    expect(summaryRes.status).toBe(200);
    const summary = ((await summaryRes.json()) as { data: DashboardSummaryDto }).data;

    expect(summary.totalEquipment).toBe(7);
    expect(summary.availableCount).toBe(2); // eqAvail + non-cal eq
    expect(summary.restrictedAvailableCount).toBe(1); // eqRestrictedAvail only
    expect(summary.restrictedCount).toBe(2); // eqRestrictedAvail + eqRestrictedDue
    expect(summary.dueSoonCount).toBe(1); // eqRestrictedDue
    expect(summary.overdueCount).toBe(1); // eqStaleOverdue
    expect(summary.underMaintenanceCount).toBe(1); // eqMaint
    expect(summary.outOfServiceCount).toBe(1); // eqOut
    expect(summary.calibrationRequiredCount).toBe(6);
    // Compliant = 6 - 1 overdue - 1 out of service = 4/6 = 66.7%
    expect(summary.compliancePct).toBe(66.7);

    // statusDistribution MUST sum exactly to totalEquipment (no double counting!)
    const distSum = summary.statusDistribution.reduce((acc, s) => acc + s.count, 0);
    expect(distSum).toBe(summary.totalEquipment);
    expect(summary.statusDistribution).toEqual([
      { status: 'AVAILABLE', count: 2 },
      { status: 'RESTRICTED', count: 1 },
      { status: 'CALIBRATION_DUE', count: 1 },
      { status: 'OVERDUE', count: 1 },
      { status: 'UNDER_MAINTENANCE', count: 1 },
      { status: 'OUT_OF_SERVICE', count: 1 },
    ]);

    // Upcoming due includes overdue + due soon (sorted earliest first)
    expect(summary.upcomingDue.map((u) => u.id)).toEqual([eqStaleOverdue, eqRestrictedDue]);

    // Drill-down API filters match KPI counts exactly!
    const getTotal = async (qs: string) => {
      const r = await callRoute(
        eqListGet,
        buildRequest(`/api/v1/equipment${qs}`, { actor: viewer }),
      );
      expect(r.status).toBe(200);
      return ((await r.json()) as { meta: { total: number } }).meta.total;
    };
    expect(await getTotal('')).toBe(summary.totalEquipment);
    expect(await getTotal('?status=AVAILABLE&restrictedOnly=false')).toBe(summary.availableCount);
    expect(await getTotal('?restrictedOnly=true')).toBe(summary.restrictedCount);
    expect(await getTotal('?status=CALIBRATION_DUE')).toBe(summary.dueSoonCount);
    expect(await getTotal('?status=OVERDUE')).toBe(summary.overdueCount);
    expect(await getTotal('?status=UNDER_MAINTENANCE')).toBe(summary.underMaintenanceCount);
    expect(await getTotal('?status=OUT_OF_SERVICE')).toBe(summary.outOfServiceCount);

    // Trends exclude the soft-deleted equipment's PASS calibration.
    const trendsRes = await callRoute(
      trendsGet,
      buildRequest('/api/v1/dashboard/trends?months=6', { actor: viewer }),
    );
    expect(trendsRes.status).toBe(200);
    const trends6 = (
      (await trendsRes.json()) as {
        data: { month: string; pass: number; fail: number; conditional: number }[];
      }
    ).data;
    expect(trends6).toHaveLength(6);
    const currentKey = todayIso.slice(0, 7);
    const curBucket = trends6.find((b) => b.month === currentKey)!;
    expect(curBucket).toEqual({ month: currentKey, pass: 1, fail: 1, conditional: 2 });

    expect((await getCalibrationTrends(24)).length).toBe(24);

    // Department summary aligns with dashboard summary.
    const deptRows = await getDepartmentSummary();
    const row = deptRows.find((r) => r.departmentId === ids.deptId)!;
    expect(row).toMatchObject({
      total: 7,
      available: 2,
      restricted: 2,
      dueSoon: 1,
      overdue: 1,
      underMaintenance: 1,
      outOfService: 1,
      onTimePct: 66.7,
    });

    const deptsRes = await callRoute(
      deptsGet,
      buildRequest('/api/v1/dashboard/departments', { actor: viewer }),
    );
    expect(deptsRes.status).toBe(200);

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
