import {
  CALIBRATION_WORKFLOW_MODES,
  computeNextDueDate,
  deriveEquipmentStatus,
  todayInTimeZone,
  newUuidV7,
  type CalibrationWorkflowMode,
  type EquipmentStatus,
} from '@toolcare/domain';
import { Prisma, type PrismaClient } from '@toolcare/db';
import {
  assertEquipmentScope,
  assertRequestedDepartmentAllowed,
  equipmentScopeWhere,
  scopeFromActor,
  type ActorAccessScope,
} from './authorization';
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
  readonly custodianUserId: string | null;
  readonly custodianUserName: string | null;
  readonly measurementRange: string | null;
  readonly resolution: string | null;
  readonly accuracySpec: string | null;
  readonly purchaseDate: string | null;
  readonly calibrationRequired: boolean;
  readonly calibrationIntervalDays: number | null;
  readonly calibrationWorkflowMode: CalibrationWorkflowMode;
  readonly intervalJustification: string | null;
  readonly ilacG24ReviewDate: string | null;
  readonly acceptanceCriteria: string;
  readonly lastCalibrationDate: string | null;
  readonly nextDueDate: string | null;
  readonly currentStatus: EquipmentStatus;
  readonly restrictedUse: boolean;
  readonly restrictionText: string | null;
  readonly retiredAt: string | null;
  readonly retirementReason: string | null;
  readonly notes: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

const EQUIPMENT_INCLUDE = {
  category: { select: { name: true } },
  department: { select: { name: true } },
  location: { select: { name: true } },
  ownerUser: { select: { fullName: true } },
  custodianUser: { select: { fullName: true } },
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
    custodianUserId: row.custodianUserId,
    custodianUserName: row.custodianUser?.fullName ?? null,
    measurementRange: row.measurementRange,
    resolution: row.resolution,
    accuracySpec: row.accuracySpec,
    purchaseDate: dateOnlyToIso(row.purchaseDate),
    calibrationRequired: row.calibrationRequired,
    calibrationIntervalDays: row.calibrationIntervalDays,
    calibrationWorkflowMode: (CALIBRATION_WORKFLOW_MODES.includes(
      row.calibrationWorkflowMode as CalibrationWorkflowMode,
    )
      ? row.calibrationWorkflowMode
      : 'OUTSOURCED') as CalibrationWorkflowMode,
    intervalJustification: row.intervalJustification,
    ilacG24ReviewDate: dateOnlyToIso(row.ilacG24ReviewDate),
    acceptanceCriteria: row.acceptanceCriteria,
    lastCalibrationDate: dateOnlyToIso(row.lastCalibrationDate),
    nextDueDate: nextDue,
    currentStatus: derived.status,
    restrictedUse: derived.restricted,
    restrictionText: derived.restrictionText,
    retiredAt: row.retiredAt?.toISOString() ?? null,
    retirementReason: row.retirementReason,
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
  scope?: ActorAccessScope,
): Promise<{ data: EquipmentDto[]; total: number; calibrationDueWindowDays: number }> {
  assertRequestedDepartmentAllowed(scope, params.departmentId);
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

  const eqScope = equipmentScopeWhere(scope);
  if (eqScope) {
    andClauses.push(eqScope);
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

  if (params.sortBy === 'currentStatus') {
    const conds: Prisma.Sql[] = [Prisma.sql`deleted_at IS NULL`];
    if (scope?.kind === 'DEPARTMENT') {
      conds.push(
        Prisma.sql`(department_id = ${scope.departmentId}::uuid OR owner_user_id = ${scope.actorId}::uuid OR custodian_user_id = ${scope.actorId}::uuid)`,
      );
    }
    if (params.departmentId) conds.push(Prisma.sql`department_id = ${params.departmentId}::uuid`);
    if (params.locationId) conds.push(Prisma.sql`location_id = ${params.locationId}::uuid`);
    if (params.categoryId) conds.push(Prisma.sql`category_id = ${params.categoryId}::uuid`);
    if (params.restrictedOnly === true) conds.push(Prisma.sql`restricted_use = true`);
    else if (params.restrictedOnly === false) conds.push(Prisma.sql`restricted_use = false`);
    if (params.search) {
      const pattern = `%${params.search}%`;
      conds.push(
        Prisma.sql`(equipment_code ILIKE ${pattern} OR name ILIKE ${pattern} OR manufacturer ILIKE ${pattern} OR model ILIKE ${pattern} OR serial_number ILIKE ${pattern})`,
      );
    }
    if (params.status === 'OUT_OF_SERVICE' || params.status === 'UNDER_MAINTENANCE') {
      conds.push(Prisma.sql`current_status = ${params.status}::"EquipmentStatus"`);
    } else if (params.status === 'OVERDUE') {
      conds.push(
        Prisma.sql`current_status NOT IN ('OUT_OF_SERVICE', 'UNDER_MAINTENANCE') AND calibration_required = true AND next_due_date IS NOT NULL AND next_due_date < ${todayDate}::date`,
      );
    } else if (params.status === 'CALIBRATION_DUE') {
      conds.push(
        Prisma.sql`current_status NOT IN ('OUT_OF_SERVICE', 'UNDER_MAINTENANCE') AND calibration_required = true AND next_due_date IS NOT NULL AND next_due_date >= ${todayDate}::date AND next_due_date <= ${dueCutoffDate}::date`,
      );
    } else if (params.status === 'AVAILABLE') {
      conds.push(
        Prisma.sql`current_status NOT IN ('OUT_OF_SERVICE', 'UNDER_MAINTENANCE') AND (calibration_required = false OR next_due_date IS NULL OR next_due_date > ${dueCutoffDate}::date)`,
      );
    }

    const whereSql = Prisma.join(conds, ' AND ');
    const orderDirection = Prisma.raw(dir === 'desc' ? 'DESC' : 'ASC');
    const offset = (params.page - 1) * params.pageSize;

    const [idRows, total] = await Promise.all([
      db.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT id
        FROM equipment
        WHERE ${whereSql}
        ORDER BY
          CASE
            WHEN current_status IN ('OUT_OF_SERVICE', 'UNDER_MAINTENANCE') THEN current_status::text
            WHEN calibration_required = true AND next_due_date IS NOT NULL AND next_due_date < ${todayDate}::date THEN 'OVERDUE'
            WHEN calibration_required = true AND next_due_date IS NOT NULL AND next_due_date <= ${dueCutoffDate}::date THEN 'CALIBRATION_DUE'
            ELSE 'AVAILABLE'
          END ${orderDirection},
          equipment_code ASC
        LIMIT ${params.pageSize}
        OFFSET ${offset}
      `),
      db.equipment.count({ where }),
    ]);

    const ids = idRows.map((r) => r.id);
    const fetched =
      ids.length === 0
        ? []
        : await db.equipment.findMany({
            where: { id: { in: ids } },
            include: EQUIPMENT_INCLUDE,
          });
    const byId = new Map(fetched.map((row) => [row.id, row]));
    const ordered = ids
      .map((id) => byId.get(id))
      .filter((row): row is NonNullable<typeof row> => Boolean(row));

    return {
      data: ordered.map((row) => toEquipmentDto(row, dueWindowDays, todayLocal)),
      total,
      calibrationDueWindowDays: dueWindowDays,
    };
  }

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
  scope?: ActorAccessScope,
): Promise<EquipmentDto[]> {
  const { data } = await listEquipment({ ...params, page: 1, pageSize: 10_000 }, db, scope);
  return data;
}

export async function getEquipmentById(
  id: string,
  db: PrismaClient = getDb(),
  scope?: ActorAccessScope,
): Promise<EquipmentDto> {
  const [row, dueWindowDays] = await Promise.all([
    db.equipment.findFirst({ where: { id, deletedAt: null }, include: EQUIPMENT_INCLUDE }),
    getDueWindowDays(db),
  ]);
  if (!row) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scope, row);
  return toEquipmentDto(row, dueWindowDays, todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE));
}

async function assertReferencesExist(
  db: PrismaClient,
  refs: {
    categoryId?: string;
    departmentId?: string;
    locationId?: string;
    ownerUserId?: string | null;
    custodianUserId?: string | null;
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
  if (refs.custodianUserId) {
    const custodian = await db.user.findFirst({
      where: { id: refs.custodianUserId, status: 'ACTIVE', deletedAt: null },
      select: { id: true },
    });
    if (!custodian) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'custodianUserId', issue: 'user_not_active' },
      ]);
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
    custodianUserId?: string | null;
    measurementRange?: string | null;
    resolution?: string | null;
    accuracySpec?: string | null;
    purchaseDate?: string | null;
    calibrationRequired: boolean;
    calibrationIntervalDays?: number | null;
    calibrationWorkflowMode?: CalibrationWorkflowMode;
    intervalJustification?: string | null;
    ilacG24ReviewDate?: string | null;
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
  assertRequestedDepartmentAllowed(scopeFromActor(actor), input.departmentId);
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
        custodianUserId: input.custodianUserId ?? null,
        measurementRange: input.measurementRange?.trim() || null,
        resolution: input.resolution?.trim() || null,
        accuracySpec: input.accuracySpec?.trim() || null,
        purchaseDate: input.purchaseDate ? isoToDateOnly(input.purchaseDate) : null,
        calibrationRequired: input.calibrationRequired,
        calibrationIntervalDays: input.calibrationRequired ? input.calibrationIntervalDays! : null,
        calibrationWorkflowMode: input.calibrationWorkflowMode ?? 'OUTSOURCED',
        intervalJustification: input.intervalJustification?.trim() || null,
        ilacG24ReviewDate: input.ilacG24ReviewDate ? isoToDateOnly(input.ilacG24ReviewDate) : null,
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
    custodianUserId?: string | null;
    measurementRange?: string | null;
    resolution?: string | null;
    accuracySpec?: string | null;
    purchaseDate?: string | null;
    calibrationRequired?: boolean;
    calibrationIntervalDays?: number | null;
    calibrationWorkflowMode?: CalibrationWorkflowMode;
    intervalJustification?: string | null;
    ilacG24ReviewDate?: string | null;
    acceptanceCriteria?: string;
    notes?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<EquipmentDto> {
  const current = await db.equipment.findFirst({ where: { id, deletedAt: null } });
  if (!current) throw new AppError('NOT_FOUND');
  const actorScope = scopeFromActor(actor);
  assertEquipmentScope(actorScope, current);
  if (input.departmentId !== undefined) {
    assertRequestedDepartmentAllowed(actorScope, input.departmentId);
  }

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
  assertRequestedDepartmentAllowed(scopeFromActor(actor), input.departmentId);
  const dueWindowDays = await getDueWindowDays(db);
  const todayLocal = todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE);

  const calConfigChanged =
    nextCalReq !== current.calibrationRequired ||
    (nextCalReq ? nextInterval : null) !== current.calibrationIntervalDays;

  const updated = await db.$transaction(async (tx) => {
    let nextDueUpdate: Date | null | undefined = undefined;
    let derivedUpdate: {
      status: EquipmentStatus;
      restricted: boolean;
      restrictionText: string | null;
    } | null = null;

    if (calConfigChanged) {
      const nextDueIso =
        !nextCalReq || !current.lastCalibrationDate || !nextInterval
          ? null
          : computeNextDueDate(dateOnlyToIso(current.lastCalibrationDate)!, nextInterval);
      nextDueUpdate = nextDueIso ? isoToDateOnly(nextDueIso) : null;

      const [openFailInv, openCorrective, latestCal, latestClosedInv] = await Promise.all([
        tx.investigation.findFirst({
          where: {
            equipmentId: id,
            status: 'OPEN',
            triggerResult: 'FAIL',
            calibrationRecord: { supersededBy: { is: null } },
          },
          select: { id: true },
        }),
        tx.maintenanceRecord.count({
          where: { equipmentId: id, maintenanceType: 'CORRECTIVE', completionStatus: 'OPEN' },
        }),
        tx.calibrationRecord.findFirst({
          where: { equipmentId: id, supersededBy: { is: null } },
          include: { investigation: true },
          orderBy: [{ performedOn: 'desc' }, { recordedAt: 'desc' }],
        }),
        tx.investigation.findFirst({
          where: {
            equipmentId: id,
            status: 'CLOSED',
            decision: { not: null },
            calibrationRecord: { supersededBy: { is: null } },
          },
          orderBy: [{ decidedAt: 'desc' }, { openedAt: 'desc' }],
        }),
      ]);

      derivedUpdate = deriveEquipmentStatus({
        calibrationRequired: nextCalReq,
        nextDueDate: nextDueIso,
        todayLocal,
        calibrationDueWindowDays: dueWindowDays,
        hasOpenFailInvestigation: Boolean(openFailInv),
        hasOpenCorrectiveMaintenance: openCorrective > 0,
        latestCalibrationResult:
          (latestCal?.result as 'PASS' | 'FAIL' | 'CONDITIONAL_RESTRICTED_USE' | undefined) ?? null,
        latestCalibrationRestrictionText: latestCal?.restrictionDescription ?? null,
        latestCalibrationHasDecision:
          latestCal?.investigation?.status === 'CLOSED' &&
          latestCal.investigation.decision !== null,
        latestDecision: latestClosedInv?.decision ?? null,
        latestDecisionRestrictionText: latestClosedInv?.restrictionText ?? null,
      });
    }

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
        ...(input.custodianUserId !== undefined ? { custodianUserId: input.custodianUserId } : {}),
        ...(input.measurementRange !== undefined
          ? { measurementRange: input.measurementRange?.trim() || null }
          : {}),
        ...(input.resolution !== undefined ? { resolution: input.resolution?.trim() || null } : {}),
        ...(input.accuracySpec !== undefined
          ? { accuracySpec: input.accuracySpec?.trim() || null }
          : {}),
        ...(input.purchaseDate !== undefined
          ? { purchaseDate: input.purchaseDate ? isoToDateOnly(input.purchaseDate) : null }
          : {}),
        calibrationRequired: nextCalReq,
        calibrationIntervalDays: nextCalReq ? nextInterval : null,
        ...(input.calibrationWorkflowMode !== undefined
          ? { calibrationWorkflowMode: input.calibrationWorkflowMode }
          : {}),
        ...(input.intervalJustification !== undefined
          ? { intervalJustification: input.intervalJustification?.trim() || null }
          : {}),
        ...(input.ilacG24ReviewDate !== undefined
          ? {
              ilacG24ReviewDate: input.ilacG24ReviewDate
                ? isoToDateOnly(input.ilacG24ReviewDate)
                : null,
            }
          : {}),
        ...(input.acceptanceCriteria !== undefined
          ? { acceptanceCriteria: input.acceptanceCriteria.trim() }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
        ...(nextDueUpdate !== undefined ? { nextDueDate: nextDueUpdate } : {}),
        ...(derivedUpdate
          ? {
              currentStatus: derivedUpdate.status,
              restrictedUse: derivedUpdate.restricted,
              restrictionText: derivedUpdate.restrictionText,
            }
          : {}),
      },
      include: EQUIPMENT_INCLUDE,
    });

    if (derivedUpdate && derivedUpdate.status !== current.currentStatus) {
      await tx.equipmentStatusHistory.create({
        data: {
          id: newUuidV7(),
          equipmentId: row.id,
          previousStatus: current.currentStatus as EquipmentStatus,
          newStatus: derivedUpdate.status,
          restrictedUse: derivedUpdate.restricted,
          restrictionText: derivedUpdate.restrictionText,
          reason: 'EQUIPMENT_UPDATED',
          changedByUserId: actor.id,
        },
      });
    }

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

export async function retireEquipment(
  actor: AuditActor,
  id: string,
  reason: string,
  db: PrismaClient = getDb(),
): Promise<EquipmentDto> {
  const current = await db.equipment.findFirst({ where: { id, deletedAt: null } });
  if (!current) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), current);
  if (current.retiredAt !== null) {
    throw new AppError('CONFLICT', [{ field: 'equipment', issue: 'already_retired' }]);
  }

  const dueWindowDays = await getDueWindowDays(db);
  const todayLocal = todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE);
  const now = new Date();

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.equipment.update({
      where: { id },
      data: {
        retiredAt: now,
        retirementReason: reason.trim(),
        currentStatus: 'OUT_OF_SERVICE',
        restrictedUse: true,
        restrictionText: `Retired: ${reason.trim()}`,
      },
      include: EQUIPMENT_INCLUDE,
    });
    await tx.equipmentStatusHistory.create({
      data: {
        id: newUuidV7(now.getTime()),
        equipmentId: id,
        previousStatus: current.currentStatus as EquipmentStatus,
        newStatus: 'OUT_OF_SERVICE',
        restrictedUse: true,
        restrictionText: `Retired: ${reason.trim()}`,
        reason: 'EQUIPMENT_RETIRED',
        changedByUserId: actor.id,
        changedAt: now,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'EQUIPMENT_RETIRED',
      entityType: 'equipment',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { equipmentCode: current.equipmentCode, reason: reason.trim() },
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
  assertEquipmentScope(scopeFromActor(actor), current);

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
  scope?: ActorAccessScope,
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
    select: { id: true, departmentId: true, ownerUserId: true, custodianUserId: true },
  });
  if (!exists) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scope, exists);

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
