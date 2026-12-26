import {
  computeNextDueDate,
  deriveEquipmentStatus,
  todayInTimeZone,
  newUuidV7,
  type EquipmentStatus,
} from '@toolcare/domain';
import type { Prisma, PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import { getEnv } from './env';
import { AppError } from './route-guard';
import type { AuditActor } from './master-data-service';

/**
 * Equipment register service (DATABASE_DESIGN.md §7, AC-EQ-01..04, C-08, C-09).
 *
 * Status is derived using the single pure domain function `deriveEquipmentStatus` both on writes
 * (persisted + recorded in append-only `equipment_status_history`) and on reads (so due/overdue
 * transitions are always accurate even before the daily background check runs).
 */

export interface EquipmentDto {
  readonly id: string;
  readonly equipmentCode: string;
  readonly name: string;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly manufacturer: string;
  readonly model: string;
  readonly serialNumber: string;
  readonly departmentId: string;
  readonly departmentName: string;
  readonly locationId: string;
  readonly locationName: string;
  readonly ownerUserId: string | null;
  readonly ownerUserName: string | null;
  readonly calibrationRequired: boolean;
  readonly calibrationIntervalDays: number | null;
  readonly acceptanceCriteria: string;
  readonly lastCalibrationDate: string | null;
  readonly nextDueDate: string | null;
  readonly currentStatus: EquipmentStatus;
  readonly restrictedUse: boolean;
  readonly restrictionText: string | null;
  readonly notes: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

const EQUIPMENT_INCLUDE = {
  category: { select: { name: true } },
  department: { select: { name: true } },
  location: { select: { name: true } },
  ownerUser: { select: { fullName: true } },
} satisfies Prisma.EquipmentInclude;

type EquipmentWithRelations = Prisma.EquipmentGetPayload<{ include: typeof EQUIPMENT_INCLUDE }>;

export function dateOnlyToIso(value: Date | null): string | null {
  if (!value) return null;
  return value.toISOString().slice(0, 10);
}

export function isoToDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/**
 * Shared read-time status derivation helper (C-09).
 * Delegates strictly to the single pure domain function `deriveEquipmentStatus()` so the
 * equipment register, dashboard KPIs, department summaries, and due schedule never drift.
 */
export function deriveReadTimeEquipmentStatus(
  row: {
    currentStatus: EquipmentStatus;
    calibrationRequired: boolean;
    nextDueDate: Date | null;
    restrictedUse: boolean;
    restrictionText?: string | null;
  },
  dueWindowDays: number,
  todayLocal: string,
): { status: EquipmentStatus; restricted: boolean; restrictionText: string | null } {
  if (row.currentStatus === 'OUT_OF_SERVICE' || row.currentStatus === 'UNDER_MAINTENANCE') {
    return {
      status: row.currentStatus,
      restricted: row.restrictedUse,
      restrictionText: row.restrictionText ?? null,
    };
  }
  return deriveEquipmentStatus({
    calibrationRequired: row.calibrationRequired,
    nextDueDate: dateOnlyToIso(row.nextDueDate),
    todayLocal,
    calibrationDueWindowDays: dueWindowDays,
    hasOpenFailInvestigation: false,
    hasOpenCorrectiveMaintenance: false,
    latestCalibrationResult: row.restrictedUse ? 'CONDITIONAL_RESTRICTED_USE' : null,
    latestCalibrationRestrictionText: row.restrictionText ?? null,
    latestCalibrationHasDecision: false,
    latestDecision: null,
    latestDecisionRestrictionText: null,
  });
}

function toEquipmentDto(
  row: EquipmentWithRelations,
  dueWindowDays: number,
  todayLocal: string,
): EquipmentDto {
  const nextDue = dateOnlyToIso(row.nextDueDate);
  // Read-time derivation (C-09) ensures due/overdue transitions never wait for the daily job.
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

  return {
    id: row.id,
    equipmentCode: row.equipmentCode,
    name: row.name,
    categoryId: row.categoryId,
    categoryName: row.category.name,
    manufacturer: row.manufacturer,
    model: row.model,
    serialNumber: row.serialNumber,
    departmentId: row.departmentId,
    departmentName: row.department.name,
    locationId: row.locationId,
    locationName: row.location.name,
    ownerUserId: row.ownerUserId,
    ownerUserName: row.ownerUser?.fullName ?? null,
    calibrationRequired: row.calibrationRequired,
    calibrationIntervalDays: row.calibrationIntervalDays,
    acceptanceCriteria: row.acceptanceCriteria,
    lastCalibrationDate: dateOnlyToIso(row.lastCalibrationDate),
    nextDueDate: nextDue,
    currentStatus: derived.status,
    restrictedUse: derived.restricted,
    restrictionText: derived.restrictionText,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function getDueWindowDays(db: PrismaClient | Prisma.TransactionClient): Promise<number> {
  const settings = await db.companySettings.findUnique({ where: { id: 1 } });
  return settings?.calibrationDueWindowDays ?? 14;
}

export type EquipmentSortField =
  'equipmentCode' | 'name' | 'department' | 'location' | 'nextDueDate' | 'currentStatus';

export async function listEquipment(
  params: {
    page: number;
    pageSize: number;
    search?: string;
    status?: EquipmentStatus;
    departmentId?: string;
    locationId?: string;
    categoryId?: string;
    restrictedOnly?: boolean;
    sortBy?: EquipmentSortField;
    sortDir?: 'asc' | 'desc';
  },
  db: PrismaClient = getDb(),
): Promise<{ data: EquipmentDto[]; total: number; calibrationDueWindowDays: number }> {
  const dueWindowDays = await getDueWindowDays(db);
  const todayLocal = todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE);
  const todayDate = isoToDateOnly(todayLocal);
  const dueCutoffDate = isoToDateOnly(computeNextDueDate(todayLocal, dueWindowDays));

  const statusFilter: Prisma.EquipmentWhereInput[] = [];
  if (params.status === 'OUT_OF_SERVICE' || params.status === 'UNDER_MAINTENANCE') {
    statusFilter.push({ currentStatus: params.status });
  } else if (params.status === 'OVERDUE') {
    statusFilter.push({
      currentStatus: { notIn: ['OUT_OF_SERVICE', 'UNDER_MAINTENANCE'] },
      calibrationRequired: true,
      nextDueDate: { not: null, lt: todayDate },
    });
  } else if (params.status === 'CALIBRATION_DUE') {
    statusFilter.push({
      currentStatus: { notIn: ['OUT_OF_SERVICE', 'UNDER_MAINTENANCE'] },
      calibrationRequired: true,
      nextDueDate: { not: null, gte: todayDate, lte: dueCutoffDate },
    });
  } else if (params.status === 'AVAILABLE') {
    statusFilter.push({
      currentStatus: { notIn: ['OUT_OF_SERVICE', 'UNDER_MAINTENANCE'] },
      OR: [
        { calibrationRequired: false },
        { nextDueDate: null },
        { nextDueDate: { gt: dueCutoffDate } },
      ],
    });
  }

  const andClauses: Prisma.EquipmentWhereInput[] = [...statusFilter];
  if (params.restrictedOnly === true) {
    andClauses.push({ restrictedUse: true });
  } else if (params.restrictedOnly === false) {
    andClauses.push({ restrictedUse: false });
  }
  if (params.search) {
    andClauses.push({
      OR: [
        { equipmentCode: { contains: params.search, mode: 'insensitive' } },
        { name: { contains: params.search, mode: 'insensitive' } },
        { manufacturer: { contains: params.search, mode: 'insensitive' } },
        { model: { contains: params.search, mode: 'insensitive' } },
        { serialNumber: { contains: params.search, mode: 'insensitive' } },
      ],
    });
  }

  const where: Prisma.EquipmentWhereInput = {
    deletedAt: null,
    ...(params.departmentId ? { departmentId: params.departmentId } : {}),
    ...(params.locationId ? { locationId: params.locationId } : {}),
    ...(params.categoryId ? { categoryId: params.categoryId } : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {}),
  };

  const dir = params.sortDir === 'desc' ? 'desc' : 'asc';
  const orderBy: Prisma.EquipmentOrderByWithRelationInput[] = (() => {
    switch (params.sortBy) {
      case 'name':
        return [{ name: dir }, { equipmentCode: 'asc' }];
      case 'department':
        return [{ department: { name: dir } }, { equipmentCode: 'asc' }];
      case 'location':
        return [{ location: { name: dir } }, { equipmentCode: 'asc' }];
      case 'nextDueDate':
        return [{ nextDueDate: { sort: dir, nulls: 'last' } }, { equipmentCode: 'asc' }];
      case 'currentStatus':
        return [{ currentStatus: dir }, { equipmentCode: 'asc' }];
      case 'equipmentCode':
      default:
        return [{ equipmentCode: dir }];
    }
  })();

  const [rows, total] = await Promise.all([
    db.equipment.findMany({
      where,
      include: EQUIPMENT_INCLUDE,
      orderBy,
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    db.equipment.count({ where }),
  ]);

  return {
    data: rows.map((row) => toEquipmentDto(row, dueWindowDays, todayLocal)),
    total,
    calibrationDueWindowDays: dueWindowDays,
  };
}

export async function listAllEquipmentForExport(
  params: {
    search?: string;
    status?: EquipmentStatus;
    departmentId?: string;
    locationId?: string;
    categoryId?: string;
    restrictedOnly?: boolean;
  },
  db: PrismaClient = getDb(),
): Promise<EquipmentDto[]> {
  const { data } = await listEquipment({ ...params, page: 1, pageSize: 10_000 }, db);
  return data;
}

export async function getEquipmentById(
  id: string,
  db: PrismaClient = getDb(),
): Promise<EquipmentDto> {
  const [row, dueWindowDays] = await Promise.all([
    db.equipment.findFirst({ where: { id, deletedAt: null }, include: EQUIPMENT_INCLUDE }),
    getDueWindowDays(db),
  ]);
  if (!row) throw new AppError('NOT_FOUND');
  return toEquipmentDto(row, dueWindowDays, todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE));
}

async function assertReferencesExist(
  db: PrismaClient,
  refs: {
    categoryId?: string;
    departmentId?: string;
    locationId?: string;
    ownerUserId?: string | null;
  },
): Promise<void> {
  if (refs.categoryId) {
    const cat = await db.equipmentCategory.findFirst({
      where: { id: refs.categoryId, deletedAt: null },
      select: { id: true },
    });
    if (!cat)
      throw new AppError('VALIDATION_FAILED', [{ field: 'categoryId', issue: 'not_found' }]);
  }
  if (refs.departmentId) {
    const dept = await db.department.findFirst({
      where: { id: refs.departmentId, deletedAt: null },
      select: { id: true },
    });
    if (!dept) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'departmentId', issue: 'not_found' }]);
    }
  }
  if (refs.locationId) {
    const loc = await db.location.findFirst({
      where: { id: refs.locationId, deletedAt: null },
      select: { id: true },
    });
    if (!loc)
      throw new AppError('VALIDATION_FAILED', [{ field: 'locationId', issue: 'not_found' }]);
  }
  if (refs.ownerUserId) {
    const user = await db.user.findFirst({
      where: { id: refs.ownerUserId, status: 'ACTIVE', deletedAt: null },
      select: { id: true },
    });
    if (!user) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'ownerUserId', issue: 'user_not_active' }]);
    }
  }
}

export async function createEquipment(
  actor: AuditActor,
  input: {
    equipmentCode: string;
    name: string;
    categoryId: string;
    manufacturer: string;
    model: string;
    serialNumber: string;
    departmentId: string;
    locationId: string;
    ownerUserId?: string | null;
    calibrationRequired: boolean;
    calibrationIntervalDays?: number | null;
    acceptanceCriteria: string;
    notes?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<EquipmentDto> {
  if (
    input.calibrationRequired &&
    (!input.calibrationIntervalDays || input.calibrationIntervalDays <= 0)
  ) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'calibrationIntervalDays', issue: 'required_when_calibration_required' },
    ]);
  }

  const equipmentCode = input.equipmentCode.trim().toUpperCase();
  const existingCode = await db.equipment.findUnique({ where: { equipmentCode } });
  if (existingCode) {
    throw new AppError('CONFLICT', [{ field: 'equipmentCode', issue: 'already_exists' }]);
  }

  const existingSerial = await db.equipment.findFirst({
    where: {
      deletedAt: null,
      manufacturer: { equals: input.manufacturer.trim(), mode: 'insensitive' },
      serialNumber: { equals: input.serialNumber.trim(), mode: 'insensitive' },
    },
  });
  if (existingSerial) {
    throw new AppError('CONFLICT', [{ field: 'serialNumber', issue: 'already_exists' }]);
  }

  await assertReferencesExist(db, input);
  const dueWindowDays = await getDueWindowDays(db);
  const todayLocal = todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE);

  const created = await db.$transaction(async (tx) => {
    const row = await tx.equipment.create({
      data: {
        id: newUuidV7(),
        equipmentCode,
        name: input.name.trim(),
        categoryId: input.categoryId,
        manufacturer: input.manufacturer.trim(),
        model: input.model.trim(),
        serialNumber: input.serialNumber.trim(),
        departmentId: input.departmentId,
        locationId: input.locationId,
        ownerUserId: input.ownerUserId ?? null,
        calibrationRequired: input.calibrationRequired,
        calibrationIntervalDays: input.calibrationRequired ? input.calibrationIntervalDays! : null,
        acceptanceCriteria: input.acceptanceCriteria.trim(),
        currentStatus: 'AVAILABLE',
        restrictedUse: false,
        notes: input.notes?.trim() || null,
      },
      include: EQUIPMENT_INCLUDE,
    });
    await tx.equipmentStatusHistory.create({
      data: {
        id: newUuidV7(),
        equipmentId: row.id,
        previousStatus: null,
        newStatus: 'AVAILABLE',
        restrictedUse: false,
        reason: 'EQUIPMENT_CREATED',
        changedByUserId: actor.id,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'EQUIPMENT_CREATED',
      entityType: 'equipment',
      entityId: row.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        equipmentCode: row.equipmentCode,
        name: row.name,
        departmentId: row.departmentId,
        locationId: row.locationId,
        calibrationRequired: row.calibrationRequired,
      },
    });
    return row;
  });

  return toEquipmentDto(created, dueWindowDays, todayLocal);
}

export async function updateEquipment(
  actor: AuditActor,
  id: string,
  input: {
    name?: string;
    categoryId?: string;
    manufacturer?: string;
    model?: string;
    serialNumber?: string;
    departmentId?: string;
    locationId?: string;
    ownerUserId?: string | null;
    calibrationRequired?: boolean;
    calibrationIntervalDays?: number | null;
    acceptanceCriteria?: string;
    notes?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<EquipmentDto> {
  const current = await db.equipment.findFirst({ where: { id, deletedAt: null } });
  if (!current) throw new AppError('NOT_FOUND');

  const nextCalReq = input.calibrationRequired ?? current.calibrationRequired;
  const nextInterval =
    input.calibrationIntervalDays !== undefined
      ? input.calibrationIntervalDays
      : current.calibrationIntervalDays;
  if (nextCalReq && (!nextInterval || nextInterval <= 0)) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'calibrationIntervalDays', issue: 'required_when_calibration_required' },
    ]);
  }

  const nextMfg = input.manufacturer?.trim() ?? current.manufacturer;
  const nextSerial = input.serialNumber?.trim() ?? current.serialNumber;
  if (
    nextMfg.toLowerCase() !== current.manufacturer.toLowerCase() ||
    nextSerial.toLowerCase() !== current.serialNumber.toLowerCase()
  ) {
    const dup = await db.equipment.findFirst({
      where: {
        deletedAt: null,
        id: { not: id },
        manufacturer: { equals: nextMfg, mode: 'insensitive' },
        serialNumber: { equals: nextSerial, mode: 'insensitive' },
      },
    });
    if (dup) throw new AppError('CONFLICT', [{ field: 'serialNumber', issue: 'already_exists' }]);
  }

  await assertReferencesExist(db, input);
  const dueWindowDays = await getDueWindowDays(db);
  const todayLocal = todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE);

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.equipment.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        manufacturer: nextMfg,
        ...(input.model !== undefined ? { model: input.model.trim() } : {}),
        serialNumber: nextSerial,
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
        ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
        ...(input.ownerUserId !== undefined ? { ownerUserId: input.ownerUserId } : {}),
        calibrationRequired: nextCalReq,
        calibrationIntervalDays: nextCalReq ? nextInterval : null,
        ...(input.acceptanceCriteria !== undefined
          ? { acceptanceCriteria: input.acceptanceCriteria.trim() }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
      },
      include: EQUIPMENT_INCLUDE,
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'EQUIPMENT_UPDATED',
      entityType: 'equipment',
      entityId: row.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        equipmentCode: row.equipmentCode,
        oldName: current.name,
        newName: row.name,
        oldDepartmentId: current.departmentId,
        newDepartmentId: row.departmentId,
        oldCalibrationRequired: current.calibrationRequired,
        newCalibrationRequired: row.calibrationRequired,
      },
    });
    return row;
  });

  return toEquipmentDto(updated, dueWindowDays, todayLocal);
}

export async function softDeleteEquipment(
  actor: AuditActor,
  id: string,
  db: PrismaClient = getDb(),
): Promise<void> {
  const current = await db.equipment.findFirst({ where: { id, deletedAt: null } });
  if (!current) throw new AppError('NOT_FOUND');

  // Guard: equipment with open investigations or open maintenance cannot be deleted.
  const [openInvestigations, openMaintenance] = await Promise.all([
    db.investigation.count({ where: { equipmentId: id, status: 'OPEN' } }),
    db.maintenanceRecord.count({ where: { equipmentId: id, completionStatus: 'OPEN' } }),
  ]);
  if (
    openInvestigations > 0 ||
    openMaintenance > 0 ||
    current.currentStatus === 'OUT_OF_SERVICE' ||
    current.currentStatus === 'UNDER_MAINTENANCE'
  ) {
    throw new AppError('CONFLICT', [
      { field: 'equipment', issue: 'has_open_investigation_or_maintenance' },
    ]);
  }

  await db.$transaction(async (tx) => {
    await tx.equipment.update({ where: { id }, data: { deletedAt: new Date() } });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'EQUIPMENT_DELETED',
      entityType: 'equipment',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { equipmentCode: current.equipmentCode, name: current.name },
    });
  });
}

export async function listEquipmentStatusHistory(
  equipmentId: string,
  db: PrismaClient = getDb(),
): Promise<
  {
    id: string;
    previousStatus: EquipmentStatus | null;
    newStatus: EquipmentStatus;
    restrictedUse: boolean;
    restrictionText: string | null;
    reason: string;
    changedByName: string | null;
    changedAt: string;
  }[]
> {
  const exists = await db.equipment.findFirst({
    where: { id: equipmentId, deletedAt: null },
    select: { id: true },
  });
  if (!exists) throw new AppError('NOT_FOUND');

  const rows = await db.equipmentStatusHistory.findMany({
    where: { equipmentId },
    include: { changedBy: { select: { fullName: true } } },
    orderBy: { changedAt: 'desc' },
  });
  return rows.map((r) => ({
    id: r.id,
    previousStatus: r.previousStatus as EquipmentStatus | null,
    newStatus: r.newStatus as EquipmentStatus,
    restrictedUse: r.restrictedUse,
    restrictionText: r.restrictionText,
    reason: r.reason,
    changedByName: r.changedBy?.fullName ?? null,
    changedAt: r.changedAt.toISOString(),
  }));
}
