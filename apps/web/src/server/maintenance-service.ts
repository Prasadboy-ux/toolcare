import { newUuidV7, todayInTimeZone } from '@toolcare/domain';
import type { Prisma, PrismaClient } from '@toolcare/db';
import { assertEquipmentScope, scopeFromActor, type ActorAccessScope } from './authorization';
import { writeAuditLog } from './audit';
import { recomputeEquipmentStatus } from './calibration-service';
import { getDb } from './db';
import { getEnv } from './env';
import { dateOnlyToIso, isoToDateOnly } from './equipment-service';
import type { AuditActor } from './master-data-service';
import { queueNotificationIfAbsent } from './notifications-service';
import { AppError } from './route-guard';

/**
 * Maintenance service (AC-MNT-01..03, C-07).
 * - Open CORRECTIVE maintenance sets UNDER_MAINTENANCE (unless OUT_OF_SERVICE takes precedence).
 * - PREVENTIVE maintenance never changes status in V1 (A-08).
 * - COMPLETED records are locked (returns 409 CONFLICT; also enforced by DB trigger).
 */

export interface MaintenanceRecordDto {
  readonly id: string;
  readonly equipmentId: string;
  readonly equipmentCode: string;
  readonly equipmentName: string;
  readonly maintenanceType: 'PREVENTIVE' | 'CORRECTIVE';
  readonly completionStatus: 'OPEN' | 'COMPLETED' | 'CANCELLED';
  readonly title: string;
  readonly description: string;
  readonly performedByName: string;
  readonly startedOn: string;
  readonly completedOn: string | null;
  readonly findings: string | null;
  readonly certificateId: string | null;
  readonly certificateFilename: string | null;
  readonly certificateWithdrawn: boolean;
  readonly createdByName: string;
  readonly completedByName: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

const MAINTENANCE_INCLUDE = {
  equipment: { select: { equipmentCode: true, name: true } },
  certificate: { select: { originalFilename: true, deletedAt: true } },
  createdBy: { select: { fullName: true } },
  completedBy: { select: { fullName: true } },
} satisfies Prisma.MaintenanceRecordInclude;

function toDto(
  row: Prisma.MaintenanceRecordGetPayload<{ include: typeof MAINTENANCE_INCLUDE }>,
): MaintenanceRecordDto {
  return {
    id: row.id,
    equipmentId: row.equipmentId,
    equipmentCode: row.equipment.equipmentCode,
    equipmentName: row.equipment.name,
    maintenanceType: row.maintenanceType,
    completionStatus: row.completionStatus,
    title: row.title,
    description: row.description,
    performedByName: row.performedByName,
    startedOn: dateOnlyToIso(row.startedOn)!,
    completedOn: dateOnlyToIso(row.completedOn),
    findings: row.findings,
    certificateId: row.certificateId,
    certificateFilename: row.certificate
      ? row.certificate.deletedAt
        ? 'Certificate withdrawn'
        : row.certificate.originalFilename
      : null,
    certificateWithdrawn: Boolean(row.certificate?.deletedAt),
    createdByName: row.createdBy.fullName,
    completedByName: row.completedBy?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listMaintenanceForEquipment(
  equipmentId: string,
  db: PrismaClient = getDb(),
  scope?: ActorAccessScope,
): Promise<MaintenanceRecordDto[]> {
  const exists = await db.equipment.findFirst({
    where: { id: equipmentId, deletedAt: null },
    select: { id: true, departmentId: true, ownerUserId: true, custodianUserId: true },
  });
  if (!exists) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scope, exists);

  const rows = await db.maintenanceRecord.findMany({
    where: { equipmentId },
    include: MAINTENANCE_INCLUDE,
    orderBy: [{ startedOn: 'desc' }, { createdAt: 'desc' }],
  });
  return rows.map(toDto);
}

export async function getMaintenanceById(
  id: string,
  db: PrismaClient = getDb(),
  scope?: ActorAccessScope,
): Promise<MaintenanceRecordDto> {
  const row = await db.maintenanceRecord.findUnique({
    where: { id },
    include: MAINTENANCE_INCLUDE,
  });
  if (!row) throw new AppError('NOT_FOUND');
  if (scope?.kind === 'DEPARTMENT') {
    const eq = await db.equipment.findUnique({
      where: { id: row.equipmentId },
      select: { departmentId: true, ownerUserId: true, custodianUserId: true },
    });
    if (eq) assertEquipmentScope(scope, eq);
  }
  return toDto(row);
}

export async function createMaintenanceRecord(
  actor: AuditActor,
  equipmentId: string,
  input: {
    maintenanceType: 'PREVENTIVE' | 'CORRECTIVE';
    title: string;
    description: string;
    performedByName: string;
    startedOn: string;
    findings?: string | null;
    certificateId?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<MaintenanceRecordDto> {
  const equipment = await db.equipment.findFirst({
    where: { id: equipmentId, deletedAt: null },
    include: { department: { select: { headUserId: true } } },
  });
  if (!equipment) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), equipment);

  let bindUnassignedCert = false;
  if (input.certificateId) {
    const cert = await db.certificate.findFirst({
      where: { id: input.certificateId, deletedAt: null },
      select: { id: true, equipmentId: true },
    });
    if (!cert) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'certificateId', issue: 'not_found' }]);
    }
    if (cert.equipmentId !== null && cert.equipmentId !== equipmentId) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'certificateId', issue: 'certificate_belongs_to_other_equipment' },
      ]);
    }
    bindUnassignedCert = cert.equipmentId === null;
  }

  const createdId = await db.$transaction(async (tx) => {
    const id = newUuidV7();
    if (bindUnassignedCert && input.certificateId) {
      await tx.certificate.update({ where: { id: input.certificateId }, data: { equipmentId } });
    }
    await tx.maintenanceRecord.create({
      data: {
        id,
        equipmentId,
        maintenanceType: input.maintenanceType,
        completionStatus: 'OPEN',
        title: input.title.trim(),
        description: input.description.trim(),
        performedByName: input.performedByName.trim(),
        startedOn: isoToDateOnly(input.startedOn),
        findings: input.findings?.trim() || null,
        certificateId: input.certificateId ?? null,
        createdByUserId: actor.id,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'MAINTENANCE_CREATED',
      entityType: 'maintenance_record',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        equipmentId,
        equipmentCode: equipment.equipmentCode,
        maintenanceType: input.maintenanceType,
        title: input.title.trim(),
      },
    });
    // Only CORRECTIVE maintenance changes equipment status (AC-MNT-01, AC-MNT-03).
    if (input.maintenanceType === 'CORRECTIVE') {
      await recomputeEquipmentStatus(tx, equipmentId, {
        reason: 'CORRECTIVE_MAINTENANCE_OPENED',
        actorUserId: actor.id,
      });
      const headId = equipment.department.headUserId;
      if (headId) {
        const now = new Date();
        const todayLocal = todayInTimeZone(now, getEnv().APP_TIME_ZONE);
        await queueNotificationIfAbsent(tx, {
          recipientUserId: headId,
          eventType: 'MAINTENANCE_OPEN',
          entityType: 'maintenance_record',
          entityId: id,
          title: `Open corrective maintenance: ${equipment.equipmentCode}`,
          body: `Maintenance "${input.title.trim()}" is open on ${equipment.name} (${equipment.equipmentCode}).`,
          channel: 'IN_APP',
          dedupeKey: `MAINTENANCE_OPEN:${id}:${headId}:${todayLocal}`,
          now,
        });
      }
    }
    return id;
  });

  return getMaintenanceById(createdId, db);
}

export async function updateMaintenanceRecord(
  actor: AuditActor,
  id: string,
  input: {
    title?: string;
    description?: string;
    performedByName?: string;
    findings?: string | null;
    certificateId?: string | null;
    completionStatus?: 'OPEN' | 'CANCELLED';
  },
  db: PrismaClient = getDb(),
): Promise<MaintenanceRecordDto> {
  const current = await db.maintenanceRecord.findUnique({
    where: { id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!current) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), current.equipment);
  if (current.completionStatus === 'COMPLETED') {
    throw new AppError('CONFLICT', [
      { field: 'maintenance', issue: 'record_is_completed_and_locked' },
    ]);
  }

  let bindOnUpdate = false;
  if (input.certificateId) {
    const cert = await db.certificate.findFirst({
      where: { id: input.certificateId, deletedAt: null },
      select: { id: true, equipmentId: true },
    });
    if (!cert) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'certificateId', issue: 'not_found' }]);
    }
    if (cert.equipmentId !== null && cert.equipmentId !== current.equipmentId) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'certificateId', issue: 'certificate_belongs_to_other_equipment' },
      ]);
    }
    bindOnUpdate = cert.equipmentId === null;
  }

  await db.$transaction(async (tx) => {
    if (bindOnUpdate && input.certificateId) {
      await tx.certificate.update({
        where: { id: input.certificateId },
        data: { equipmentId: current.equipmentId },
      });
    }
    await tx.maintenanceRecord.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description.trim() } : {}),
        ...(input.performedByName !== undefined
          ? { performedByName: input.performedByName.trim() }
          : {}),
        ...(input.findings !== undefined ? { findings: input.findings?.trim() || null } : {}),
        ...(input.certificateId !== undefined ? { certificateId: input.certificateId } : {}),
        ...(input.completionStatus !== undefined
          ? { completionStatus: input.completionStatus }
          : {}),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action:
        input.completionStatus === 'CANCELLED' ? 'MAINTENANCE_CANCELLED' : 'MAINTENANCE_UPDATED',
      entityType: 'maintenance_record',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { equipmentId: current.equipmentId, completionStatus: input.completionStatus },
    });
    if (current.maintenanceType === 'CORRECTIVE' && input.completionStatus === 'CANCELLED') {
      await recomputeEquipmentStatus(tx, current.equipmentId, {
        reason: 'CORRECTIVE_MAINTENANCE_CANCELLED',
        actorUserId: actor.id,
      });
    }
  });

  return getMaintenanceById(id, db);
}

export async function completeMaintenanceRecord(
  actor: AuditActor,
  id: string,
  input: { completedOn: string; findings?: string | null; certificateId?: string | null },
  db: PrismaClient = getDb(),
): Promise<MaintenanceRecordDto> {
  const current = await db.maintenanceRecord.findUnique({
    where: { id },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!current) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), current.equipment);
  if (current.completionStatus !== 'OPEN') {
    throw new AppError('CONFLICT', [{ field: 'maintenance', issue: 'not_open' }]);
  }
  const startedIso = dateOnlyToIso(current.startedOn)!;
  if (input.completedOn < startedIso) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'completedOn', issue: 'must_be_on_or_after_started_on' },
    ]);
  }
  let bindOnComplete = false;
  if (input.certificateId) {
    const cert = await db.certificate.findFirst({
      where: { id: input.certificateId, deletedAt: null },
      select: { id: true, equipmentId: true },
    });
    if (!cert) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'certificateId', issue: 'not_found' }]);
    }
    if (cert.equipmentId !== null && cert.equipmentId !== current.equipmentId) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'certificateId', issue: 'certificate_belongs_to_other_equipment' },
      ]);
    }
    bindOnComplete = cert.equipmentId === null;
  }

  await db.$transaction(async (tx) => {
    if (bindOnComplete && input.certificateId) {
      await tx.certificate.update({
        where: { id: input.certificateId },
        data: { equipmentId: current.equipmentId },
      });
    }
    await tx.maintenanceRecord.update({
      where: { id },
      data: {
        completionStatus: 'COMPLETED',
        completedOn: isoToDateOnly(input.completedOn),
        ...(input.findings !== undefined ? { findings: input.findings?.trim() || null } : {}),
        ...(input.certificateId !== undefined ? { certificateId: input.certificateId } : {}),
        completedByUserId: actor.id,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'MAINTENANCE_COMPLETED',
      entityType: 'maintenance_record',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        equipmentId: current.equipmentId,
        maintenanceType: current.maintenanceType,
        completedOn: input.completedOn,
      },
    });
    if (current.maintenanceType === 'CORRECTIVE') {
      await recomputeEquipmentStatus(tx, current.equipmentId, {
        reason: 'CORRECTIVE_MAINTENANCE_COMPLETED',
        actorUserId: actor.id,
      });
    }
  });

  return getMaintenanceById(id, db);
}
