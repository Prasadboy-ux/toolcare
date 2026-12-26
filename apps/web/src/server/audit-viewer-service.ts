import type { Prisma, PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import type { AuditActor } from './master-data-service';

export interface AuditLogDto {
  readonly id: string;
  readonly occurredAt: string;
  readonly actorUserId: string | null;
  readonly actorName: string | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly ipAddress: string | null;
  readonly summary: unknown;
  readonly requestId: string | null;
}

export interface AuditLogQuery {
  page: number;
  pageSize: number;
  actorUserId?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  from?: string;
  to?: string;
}

function buildWhere(query: Omit<AuditLogQuery, 'page' | 'pageSize'>): Prisma.AuditLogWhereInput {
  return {
    ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
    ...(query.action ? { action: { contains: query.action, mode: 'insensitive' } } : {}),
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(query.entityId ? { entityId: query.entityId } : {}),
    ...(query.from || query.to
      ? {
          occurredAt: {
            ...(query.from ? { gte: new Date(`${query.from}T00:00:00.000Z`) } : {}),
            ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
          },
        }
      : {}),
  };
}

/** Queries audit logs and writes an `AUDIT_LOG_VIEWED` entry in the same call. */
export async function listAuditLogs(
  actor: AuditActor,
  query: AuditLogQuery,
  db: PrismaClient = getDb(),
): Promise<{ data: AuditLogDto[]; total: number }> {
  const where = buildWhere(query);
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      include: { actorUser: { select: { fullName: true } } },
      orderBy: { id: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    db.auditLog.count({ where }),
  ]);

  await db.$transaction(async (tx) => {
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'AUDIT_LOG_VIEWED',
      entityType: 'audit_log',
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        page: query.page,
        actionFilter: query.action ?? null,
        entityTypeFilter: query.entityType ?? null,
      },
    });
  });

  return {
    data: rows.map((r) => ({
      id: r.id.toString(),
      occurredAt: r.occurredAt.toISOString(),
      actorUserId: r.actorUserId,
      actorName: r.actorUser?.fullName ?? null,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      ipAddress: r.ipAddress,
      summary: r.summary,
      requestId: r.requestId,
    })),
    total,
  };
}

export async function listAuditLogsForExport(
  actor: AuditActor,
  query: Omit<AuditLogQuery, 'page' | 'pageSize'>,
  db: PrismaClient = getDb(),
): Promise<AuditLogDto[]> {
  const where = buildWhere(query);
  const rows = await db.auditLog.findMany({
    where,
    include: { actorUser: { select: { fullName: true } } },
    orderBy: { id: 'desc' },
    take: 5000,
  });

  await db.$transaction(async (tx) => {
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'EXPORT_CSV',
      entityType: 'audit_log',
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { rowCount: rows.length },
    });
  });

  return rows.map((r) => ({
    id: r.id.toString(),
    occurredAt: r.occurredAt.toISOString(),
    actorUserId: r.actorUserId,
    actorName: r.actorUser?.fullName ?? null,
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    ipAddress: r.ipAddress,
    summary: r.summary,
    requestId: r.requestId,
  }));
}
