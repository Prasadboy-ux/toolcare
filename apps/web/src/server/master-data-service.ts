import { newUuidV7, type RoleName } from '@toolcare/domain';
import type { PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import { AppError } from './route-guard';

/**
 * Master data service: Departments (with nullable headUserId per C-12), Locations, and
 * Equipment Categories (C-11). All deletes are soft deletes blocked when referenced by active
 * records (DATABASE_DESIGN.md §8).
 */

export interface AuditActor {
  readonly id: string;
  readonly ipAddress: string | null;
  readonly requestId: string;
  readonly role?: RoleName;
  readonly departmentId?: string | null;
}

export interface DepartmentDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly headUserId: string | null;
  readonly headUserName: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SimpleMasterDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

export async function listDepartments(db: PrismaClient = getDb()): Promise<DepartmentDto[]> {
  const rows = await db.department.findMany({
    where: { deletedAt: null },
    include: { headUser: { select: { fullName: true } } },
    orderBy: { name: 'asc' },
  });
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    headUserId: row.headUserId,
    headUserName: row.headUser?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function getDepartmentById(
  id: string,
  db: PrismaClient = getDb(),
): Promise<DepartmentDto> {
  const row = await db.department.findFirst({
    where: { id, deletedAt: null },
    include: { headUser: { select: { fullName: true } } },
  });
  if (!row) throw new AppError('NOT_FOUND');
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    headUserId: row.headUserId,
    headUserName: row.headUser?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertValidHeadUser(
  db: PrismaClient,
  headUserId: string | null | undefined,
): Promise<void> {
  if (!headUserId) return;
  const user = await db.user.findFirst({
    where: { id: headUserId, status: 'ACTIVE', deletedAt: null },
    select: { id: true },
  });
  if (!user) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'headUserId', issue: 'user_not_active' }]);
  }
}

export async function createDepartment(
  actor: AuditActor,
  input: { code: string; name: string; headUserId?: string | null },
  db: PrismaClient = getDb(),
): Promise<DepartmentDto> {
  const code = normalizeCode(input.code);
  const existing = await db.department.findUnique({ where: { code } });
  if (existing) {
    throw new AppError('CONFLICT', [{ field: 'code', issue: 'already_exists' }]);
  }
  await assertValidHeadUser(db, input.headUserId);

  const created = await db.$transaction(async (tx) => {
    const row = await tx.department.create({
      data: {
        id: newUuidV7(),
        code,
        name: input.name.trim(),
        headUserId: input.headUserId ?? null,
      },
      include: { headUser: { select: { fullName: true } } },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'DEPARTMENT_CREATED',
      entityType: 'department',
      entityId: row.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { code: row.code, name: row.name, headUserId: row.headUserId },
    });
    return row;
  });

  return {
    id: created.id,
    code: created.code,
    name: created.name,
    headUserId: created.headUserId,
    headUserName: created.headUser?.fullName ?? null,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateDepartment(
  actor: AuditActor,
  id: string,
  input: { code?: string; name?: string; headUserId?: string | null },
  db: PrismaClient = getDb(),
): Promise<DepartmentDto> {
  const current = await db.department.findFirst({ where: { id, deletedAt: null } });
  if (!current) throw new AppError('NOT_FOUND');

  const nextCode = input.code !== undefined ? normalizeCode(input.code) : current.code;
  if (nextCode !== current.code) {
    const dup = await db.department.findUnique({ where: { code: nextCode } });
    if (dup) throw new AppError('CONFLICT', [{ field: 'code', issue: 'already_exists' }]);
  }
  if (input.headUserId !== undefined) {
    await assertValidHeadUser(db, input.headUserId);
  }

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.department.update({
      where: { id },
      data: {
        code: nextCode,
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.headUserId !== undefined ? { headUserId: input.headUserId } : {}),
      },
      include: { headUser: { select: { fullName: true } } },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'DEPARTMENT_UPDATED',
      entityType: 'department',
      entityId: row.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        oldCode: current.code,
        newCode: row.code,
        oldName: current.name,
        newName: row.name,
        oldHeadUserId: current.headUserId,
        newHeadUserId: row.headUserId,
      },
    });
    return row;
  });

  return {
    id: updated.id,
    code: updated.code,
    name: updated.name,
    headUserId: updated.headUserId,
    headUserName: updated.headUser?.fullName ?? null,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function softDeleteDepartment(
  actor: AuditActor,
  id: string,
  db: PrismaClient = getDb(),
): Promise<void> {
  const current = await db.department.findFirst({ where: { id, deletedAt: null } });
  if (!current) throw new AppError('NOT_FOUND');

  const activeUsers = await db.user.count({ where: { departmentId: id, deletedAt: null } });
  if (activeUsers > 0) {
    throw new AppError('CONFLICT', [{ field: 'department', issue: 'has_active_users' }]);
  }
  const activeEquipment = await db.equipment.count({
    where: { departmentId: id, deletedAt: null },
  });
  if (activeEquipment > 0) {
    throw new AppError('CONFLICT', [{ field: 'department', issue: 'has_active_equipment' }]);
  }

  await db.$transaction(async (tx) => {
    await tx.department.update({ where: { id }, data: { deletedAt: new Date() } });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'DEPARTMENT_DELETED',
      entityType: 'department',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { code: current.code, name: current.name },
    });
  });
}

// --- Locations ---

export async function listLocations(db: PrismaClient = getDb()): Promise<SimpleMasterDto[]> {
  const rows = await db.location.findMany({
    where: { deletedAt: null },
    orderBy: { name: 'asc' },
  });
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function getLocationById(
  id: string,
  db: PrismaClient = getDb(),
): Promise<SimpleMasterDto> {
  const row = await db.location.findFirst({ where: { id, deletedAt: null } });
  if (!row) throw new AppError('NOT_FOUND');
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createLocation(
  actor: AuditActor,
  input: { code: string; name: string; description?: string | null },
  db: PrismaClient = getDb(),
): Promise<SimpleMasterDto> {
  const code = normalizeCode(input.code);
  const existing = await db.location.findUnique({ where: { code } });
  if (existing) throw new AppError('CONFLICT', [{ field: 'code', issue: 'already_exists' }]);

  const created = await db.$transaction(async (tx) => {
    const row = await tx.location.create({
      data: {
        id: newUuidV7(),
        code,
        name: input.name.trim(),
        description: input.description?.trim() || null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'LOCATION_CREATED',
      entityType: 'location',
      entityId: row.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { code: row.code, name: row.name },
    });
    return row;
  });

  return {
    id: created.id,
    code: created.code,
    name: created.name,
    description: created.description,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateLocation(
  actor: AuditActor,
  id: string,
  input: { code?: string; name?: string; description?: string | null },
  db: PrismaClient = getDb(),
): Promise<SimpleMasterDto> {
  const current = await db.location.findFirst({ where: { id, deletedAt: null } });
  if (!current) throw new AppError('NOT_FOUND');

  const nextCode = input.code !== undefined ? normalizeCode(input.code) : current.code;
  if (nextCode !== current.code) {
    const dup = await db.location.findUnique({ where: { code: nextCode } });
    if (dup) throw new AppError('CONFLICT', [{ field: 'code', issue: 'already_exists' }]);
  }

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.location.update({
      where: { id },
      data: {
        code: nextCode,
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined
          ? { description: input.description?.trim() || null }
          : {}),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'LOCATION_UPDATED',
      entityType: 'location',
      entityId: row.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        oldCode: current.code,
        newCode: row.code,
        oldName: current.name,
        newName: row.name,
      },
    });
    return row;
  });

  return {
    id: updated.id,
    code: updated.code,
    name: updated.name,
    description: updated.description,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function softDeleteLocation(
  actor: AuditActor,
  id: string,
  db: PrismaClient = getDb(),
): Promise<void> {
  const current = await db.location.findFirst({ where: { id, deletedAt: null } });
  if (!current) throw new AppError('NOT_FOUND');

  const activeEquipment = await db.equipment.count({ where: { locationId: id, deletedAt: null } });
  if (activeEquipment > 0) {
    throw new AppError('CONFLICT', [{ field: 'location', issue: 'has_active_equipment' }]);
  }

  await db.$transaction(async (tx) => {
    await tx.location.update({ where: { id }, data: { deletedAt: new Date() } });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'LOCATION_DELETED',
      entityType: 'location',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { code: current.code, name: current.name },
    });
  });
}

// --- Equipment Categories (C-11) ---

export async function listCategories(db: PrismaClient = getDb()): Promise<SimpleMasterDto[]> {
  const rows = await db.equipmentCategory.findMany({
    where: { deletedAt: null },
    orderBy: { name: 'asc' },
  });
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function getCategoryById(
  id: string,
  db: PrismaClient = getDb(),
): Promise<SimpleMasterDto> {
  const row = await db.equipmentCategory.findFirst({ where: { id, deletedAt: null } });
  if (!row) throw new AppError('NOT_FOUND');
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createCategory(
  actor: AuditActor,
  input: { code: string; name: string; description?: string | null },
  db: PrismaClient = getDb(),
): Promise<SimpleMasterDto> {
  const code = normalizeCode(input.code);
  const existing = await db.equipmentCategory.findUnique({ where: { code } });
  if (existing) throw new AppError('CONFLICT', [{ field: 'code', issue: 'already_exists' }]);

  const created = await db.$transaction(async (tx) => {
    const row = await tx.equipmentCategory.create({
      data: {
        id: newUuidV7(),
        code,
        name: input.name.trim(),
        description: input.description?.trim() || null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CATEGORY_CREATED',
      entityType: 'category',
      entityId: row.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { code: row.code, name: row.name },
    });
    return row;
  });

  return {
    id: created.id,
    code: created.code,
    name: created.name,
    description: created.description,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateCategory(
  actor: AuditActor,
  id: string,
  input: { code?: string; name?: string; description?: string | null },
  db: PrismaClient = getDb(),
): Promise<SimpleMasterDto> {
  const current = await db.equipmentCategory.findFirst({ where: { id, deletedAt: null } });
  if (!current) throw new AppError('NOT_FOUND');

  const nextCode = input.code !== undefined ? normalizeCode(input.code) : current.code;
  if (nextCode !== current.code) {
    const dup = await db.equipmentCategory.findUnique({ where: { code: nextCode } });
    if (dup) throw new AppError('CONFLICT', [{ field: 'code', issue: 'already_exists' }]);
  }

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.equipmentCategory.update({
      where: { id },
      data: {
        code: nextCode,
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined
          ? { description: input.description?.trim() || null }
          : {}),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CATEGORY_UPDATED',
      entityType: 'category',
      entityId: row.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        oldCode: current.code,
        newCode: row.code,
        oldName: current.name,
        newName: row.name,
      },
    });
    return row;
  });

  return {
    id: updated.id,
    code: updated.code,
    name: updated.name,
    description: updated.description,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function softDeleteCategory(
  actor: AuditActor,
  id: string,
  db: PrismaClient = getDb(),
): Promise<void> {
  const current = await db.equipmentCategory.findFirst({ where: { id, deletedAt: null } });
  if (!current) throw new AppError('NOT_FOUND');

  const activeEquipment = await db.equipment.count({ where: { categoryId: id, deletedAt: null } });
  if (activeEquipment > 0) {
    throw new AppError('CONFLICT', [{ field: 'category', issue: 'has_active_equipment' }]);
  }

  await db.$transaction(async (tx) => {
    await tx.equipmentCategory.update({ where: { id }, data: { deletedAt: new Date() } });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CATEGORY_DELETED',
      entityType: 'category',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { code: current.code, name: current.name },
    });
  });
}
