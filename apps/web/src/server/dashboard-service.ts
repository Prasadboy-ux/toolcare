import { computeNextDueDate, todayInTimeZone, type EquipmentStatus } from '@toolcare/domain';
import type { PrismaClient } from '@toolcare/db';
import { getDb } from './db';
import { getEnv } from './env';
import { equipmentScopeWhere, type ActorAccessScope } from './authorization';
import { dateOnlyToIso, deriveReadTimeEquipmentStatus, isoToDateOnly } from './equipment-service';

/**
 * Dashboard & reporting service (DASHBOARD_DESIGN.md, AC-DSH-01..03, C-08).
 * Every figure is computed directly from database records. When the database is empty, every
 * count is zero, compliancePct is null (rendered as "n/a"), and lists are empty.
 */

export type DistributionStatus = EquipmentStatus | 'RESTRICTED';

export interface DashboardSummaryDto {
  readonly calibrationDueWindowDays: number;
  readonly totalEquipment: number;
  readonly availableCount: number;
  readonly restrictedAvailableCount: number;
  readonly restrictedCount: number;
  readonly dueSoonCount: number;
  readonly overdueCount: number;
  readonly underMaintenanceCount: number;
  readonly outOfServiceCount: number;
  readonly calibrationRequiredCount: number;
  readonly compliancePct: number | null;
  readonly statusDistribution: readonly { status: DistributionStatus; count: number }[];
  readonly upcomingDue: readonly {
    id: string;
    equipmentCode: string;
    name: string;
    departmentName: string;
    nextDueDate: string;
    status: EquipmentStatus;
    restrictedUse: boolean;
  }[];
  readonly recentActivity: readonly {
    id: string;
    action: string;
    entityType: string;
    actorName: string;
    occurredAt: string;
  }[];
  readonly failedNotificationCount: number;
}

export async function getDashboardSummary(
  options: {
    includeAdminMetrics?: boolean;
    db?: PrismaClient;
    now?: Date;
    scope?: ActorAccessScope;
  } = {},
): Promise<DashboardSummaryDto> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const eqScope = equipmentScopeWhere(options.scope);
  const settings = await db.companySettings.findUnique({ where: { id: 1 } });
  const dueWindowDays = settings?.calibrationDueWindowDays ?? 14;
  const todayLocal = todayInTimeZone(now, getEnv().APP_TIME_ZONE);
  const dueCutoffIso = computeNextDueDate(todayLocal, dueWindowDays);

  const equipmentRows = await db.equipment.findMany({
    where: eqScope ? { deletedAt: null, ...eqScope } : { deletedAt: null },
    select: {
      id: true,
      equipmentCode: true,
      name: true,
      currentStatus: true,
      calibrationRequired: true,
      nextDueDate: true,
      restrictedUse: true,
      restrictionText: true,
      department: { select: { name: true } },
    },
  });

  let availableCount = 0;
  let restrictedAvailableCount = 0;
  let restrictedCount = 0;
  let dueSoonCount = 0;
  let overdueCount = 0;
  let underMaintenanceCount = 0;
  let outOfServiceCount = 0;
  let calibrationRequiredCount = 0;
  let compliantCount = 0;

  const upcomingCandidates: {
    id: string;
    equipmentCode: string;
    name: string;
    departmentName: string;
    nextDueDate: string;
    status: EquipmentStatus;
    restrictedUse: boolean;
  }[] = [];

  for (const row of equipmentRows) {
    const derived = deriveReadTimeEquipmentStatus(
      {
        currentStatus: row.currentStatus as EquipmentStatus,
        calibrationRequired: row.calibrationRequired,
        nextDueDate: row.nextDueDate,
        restrictedUse: row.restrictedUse,
        restrictionText: row.restrictionText,
      },
      dueWindowDays,
      todayLocal,
    );
    const status = derived.status;

    if (derived.restricted) restrictedCount++;

    if (status === 'AVAILABLE') {
      if (derived.restricted) restrictedAvailableCount++;
      else availableCount++;
    } else if (status === 'CALIBRATION_DUE') {
      dueSoonCount++;
    } else if (status === 'OVERDUE') {
      overdueCount++;
    } else if (status === 'UNDER_MAINTENANCE') {
      underMaintenanceCount++;
    } else if (status === 'OUT_OF_SERVICE') {
      outOfServiceCount++;
    }

    if (row.calibrationRequired) {
      calibrationRequiredCount++;
      if (status !== 'OVERDUE' && status !== 'OUT_OF_SERVICE') {
        compliantCount++;
      }
      if (row.nextDueDate) {
        const dueIso = dateOnlyToIso(row.nextDueDate)!;
        if (dueIso <= dueCutoffIso) {
          upcomingCandidates.push({
            id: row.id,
            equipmentCode: row.equipmentCode,
            name: row.name,
            departmentName: row.department.name,
            nextDueDate: dueIso,
            status,
            restrictedUse: derived.restricted,
          });
        }
      }
    }
  }

  upcomingCandidates.sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));

  const compliancePct =
    calibrationRequiredCount === 0
      ? null
      : Math.round((compliantCount / calibrationRequiredCount) * 1000) / 10;

  const recentAudit = await db.auditLog.findMany({
    where: options.includeAdminMetrics
      ? undefined
      : {
          entityType: {
            in: ['equipment', 'calibration_record', 'maintenance_record', 'certificate'],
          },
        },
    include: { actorUser: { select: { fullName: true } } },
    orderBy: { occurredAt: 'desc' },
    take: 20,
  });

  const failedNotificationCount = options.includeAdminMetrics
    ? await db.notification.count({ where: { deliveryStatus: 'FAILED' } })
    : 0;

  return {
    calibrationDueWindowDays: dueWindowDays,
    totalEquipment: equipmentRows.length,
    availableCount,
    restrictedAvailableCount,
    restrictedCount,
    dueSoonCount,
    overdueCount,
    underMaintenanceCount,
    outOfServiceCount,
    calibrationRequiredCount,
    compliancePct,
    statusDistribution: [
      { status: 'AVAILABLE', count: availableCount },
      { status: 'RESTRICTED', count: restrictedAvailableCount },
      { status: 'CALIBRATION_DUE', count: dueSoonCount },
      { status: 'OVERDUE', count: overdueCount },
      { status: 'UNDER_MAINTENANCE', count: underMaintenanceCount },
      { status: 'OUT_OF_SERVICE', count: outOfServiceCount },
    ],
    upcomingDue: upcomingCandidates.slice(0, 30),
    recentActivity: recentAudit.map((entry) => ({
      id: entry.id.toString(),
      action: entry.action,
      entityType: entry.entityType,
      actorName: entry.actorUser?.fullName ?? 'System',
      occurredAt: entry.occurredAt.toISOString(),
    })),
    failedNotificationCount,
  };
}

export async function getCalibrationTrends(
  months: number = 12,
  db: PrismaClient = getDb(),
  now: Date = new Date(),
  scope?: ActorAccessScope,
): Promise<readonly { month: string; pass: number; fail: number; conditional: number }[]> {
  const clamped = months === 6 || months === 24 ? months : 12;
  const eqScope = equipmentScopeWhere(scope);
  const buckets: { month: string; pass: number; fail: number; conditional: number }[] = [];
  const indexMap = new Map<string, number>();

  for (let i = clamped - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    indexMap.set(key, buckets.length);
    buckets.push({ month: key, pass: 0, fail: 0, conditional: 0 });
  }

  const startIso = `${buckets[0]!.month}-01`;
  const records = await db.calibrationRecord.findMany({
    where: {
      supersededBy: { is: null },
      performedOn: { gte: isoToDateOnly(startIso) },
      equipment: eqScope ? { deletedAt: null, ...eqScope } : { deletedAt: null },
    },
    select: { performedOn: true, result: true },
  });

  for (const r of records) {
    const key = dateOnlyToIso(r.performedOn)!.slice(0, 7);
    const idx = indexMap.get(key);
    if (idx === undefined) continue;
    const bucket = buckets[idx]!;
    if (r.result === 'PASS') bucket.pass++;
    else if (r.result === 'FAIL') bucket.fail++;
    else bucket.conditional++;
  }

  return buckets;
}

export async function getDepartmentSummary(
  db: PrismaClient = getDb(),
  now: Date = new Date(),
  scope?: ActorAccessScope,
): Promise<
  readonly {
    departmentId: string;
    departmentName: string;
    total: number;
    available: number;
    restricted: number;
    dueSoon: number;
    overdue: number;
    underMaintenance: number;
    outOfService: number;
    onTimePct: number | null;
  }[]
> {
  const settings = await db.companySettings.findUnique({ where: { id: 1 } });
  const dueWindowDays = settings?.calibrationDueWindowDays ?? 14;
  const todayLocal = todayInTimeZone(now, getEnv().APP_TIME_ZONE);
  const eqScope = equipmentScopeWhere(scope);

  const departments = await db.department.findMany({
    where:
      scope?.kind === 'DEPARTMENT'
        ? {
            deletedAt: null,
            OR: [
              { id: scope.departmentId },
              {
                equipment: {
                  some: {
                    deletedAt: null,
                    OR: [{ ownerUserId: scope.actorId }, { custodianUserId: scope.actorId }],
                  },
                },
              },
            ],
          }
        : { deletedAt: null },
    include: {
      equipment: {
        where: eqScope ? { deletedAt: null, ...eqScope } : { deletedAt: null },
        select: {
          currentStatus: true,
          calibrationRequired: true,
          nextDueDate: true,
          restrictedUse: true,
          restrictionText: true,
        },
      },
    },
    orderBy: { name: 'asc' },
  });

  return departments.map((dept) => {
    let available = 0;
    let restricted = 0;
    let dueSoon = 0;
    let overdue = 0;
    let underMaintenance = 0;
    let outOfService = 0;
    let calReq = 0;
    let onTime = 0;

    for (const eq of dept.equipment) {
      const derived = deriveReadTimeEquipmentStatus(
        {
          currentStatus: eq.currentStatus as EquipmentStatus,
          calibrationRequired: eq.calibrationRequired,
          nextDueDate: eq.nextDueDate,
          restrictedUse: eq.restrictedUse,
          restrictionText: eq.restrictionText,
        },
        dueWindowDays,
        todayLocal,
      );
      if (derived.restricted) restricted++;
      if (derived.status === 'AVAILABLE') {
        if (!derived.restricted) available++;
      } else if (derived.status === 'CALIBRATION_DUE') {
        dueSoon++;
      } else if (derived.status === 'OVERDUE') {
        overdue++;
      } else if (derived.status === 'UNDER_MAINTENANCE') {
        underMaintenance++;
      } else {
        outOfService++;
      }

      if (eq.calibrationRequired) {
        calReq++;
        if (derived.status !== 'OVERDUE' && derived.status !== 'OUT_OF_SERVICE') onTime++;
      }
    }

    return {
      departmentId: dept.id,
      departmentName: dept.name,
      total: dept.equipment.length,
      available,
      restricted,
      dueSoon,
      overdue,
      underMaintenance,
      outOfService,
      onTimePct: calReq === 0 ? null : Math.round((onTime / calReq) * 1000) / 10,
    };
  });
}
