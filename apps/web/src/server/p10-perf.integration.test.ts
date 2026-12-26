import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newUuidV7 } from '@toolcare/domain';
import { GET as eqListGet } from '@/app/api/v1/equipment/route';
import { GET as dashGet } from '@/app/api/v1/dashboard/summary/route';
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

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx]! * 100) / 100;
}

describe('P10 performance benchmark with 5,000 equipment records', () => {
  let viewer: TestActor;
  let admin: TestActor;
  let benchDeptId = '';

  beforeAll(async () => {
    await ensureTestRbacSeeded();
    admin = await createTestActor('ADMIN');
    viewer = await createTestActor('VIEWER');

    const deptId = (
      (await (
        await callRoute(
          deptPost,
          buildRequest('/api/v1/departments', {
            method: 'POST',
            actor: admin,
            body: { code: `PFD-${uniqueSuffix('d').slice(-5).toUpperCase()}`, name: 'Perf Dept' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    benchDeptId = deptId;
    const locId = (
      (await (
        await callRoute(
          locPost,
          buildRequest('/api/v1/locations', {
            method: 'POST',
            actor: admin,
            body: { code: `PFL-${uniqueSuffix('l').slice(-5).toUpperCase()}`, name: 'Perf Loc' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    const catId = (
      (await (
        await callRoute(
          catPost,
          buildRequest('/api/v1/categories', {
            method: 'POST',
            actor: admin,
            body: { code: `PFC-${uniqueSuffix('c').slice(-5).toUpperCase()}`, name: 'Perf Cat' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;

    const db = getDb();
    const prefix = uniqueSuffix('PF').toUpperCase();
    const batch = Array.from({ length: 5000 }, (_, i) => ({
      id: newUuidV7(),
      equipmentCode: `${prefix}-${String(i + 1).padStart(4, '0')}`,
      name: `Perf Caliper ${i + 1}`,
      categoryId: catId,
      manufacturer: 'Mitutoyo',
      model: '500-196',
      serialNumber: `${prefix}-SN-${i + 1}`,
      departmentId: deptId,
      locationId: locId,
      calibrationRequired: true,
      calibrationIntervalDays: 365,
      acceptanceCriteria: '+/- 0.02 mm',
      nextDueDate: new Date(Date.UTC(2027, i % 12, 1 + (i % 28))),
      currentStatus: 'AVAILABLE' as const,
      restrictedUse: false,
    }));

    for (let offset = 0; offset < batch.length; offset += 1000) {
      await db.equipment.createMany({ data: batch.slice(offset, offset + 1000) });
    }
  });

  afterAll(async () => {
    if (benchDeptId) {
      await getDb().equipment.updateMany({
        where: { departmentId: benchDeptId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      await getDb().department.updateMany({
        where: { id: benchDeptId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
    }
  });

  it('keeps P95 latency under 300 ms for paginated equipment list and dashboard summary', async () => {
    // Warm up
    await callRoute(
      eqListGet,
      buildRequest('/api/v1/equipment?page=1&pageSize=25', { actor: viewer }),
    );
    await callRoute(dashGet, buildRequest('/api/v1/dashboard/summary', { actor: viewer }));

    const eqTimes: number[] = [];
    const dashTimes: number[] = [];
    for (let i = 0; i < 20; i++) {
      const t0 = performance.now();
      const eqRes = await callRoute(
        eqListGet,
        buildRequest(`/api/v1/equipment?page=${(i % 5) + 1}&pageSize=25`, { actor: viewer }),
      );
      eqTimes.push(performance.now() - t0);
      expect(eqRes.status).toBe(200);

      const t1 = performance.now();
      const dashRes = await callRoute(
        dashGet,
        buildRequest('/api/v1/dashboard/summary', { actor: viewer }),
      );
      dashTimes.push(performance.now() - t1);
      expect(dashRes.status).toBe(200);
    }

    const eqP95 = percentile(eqTimes, 95);
    const dashP95 = percentile(dashTimes, 95);
    console.warn(`5,000-equipment P95: /equipment=${eqP95}ms, /dashboard/summary=${dashP95}ms`);
    expect(eqP95).toBeLessThan(300);
    expect(dashP95).toBeLessThan(300);
  });
});
