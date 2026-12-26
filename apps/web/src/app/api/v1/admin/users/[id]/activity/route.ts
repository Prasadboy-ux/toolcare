import { isUuid } from '@toolcare/domain';
import { getDb } from '@/server/db';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'audit:read' },
  async ({ params, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const db = getDb();
    const rows = await db.auditLog.findMany({
      where: {
        OR: [{ actorUserId: params.id }, { entityType: 'user', entityId: params.id }],
      },
      orderBy: { occurredAt: 'desc' },
      take: 50,
    });
    return Response.json(
      {
        data: rows.map((row) => ({
          id: row.id.toString(),
          occurredAt: row.occurredAt.toISOString(),
          actorUserId: row.actorUserId,
          action: row.action,
          entityType: row.entityType,
          entityId: row.entityId,
          summary: row.summary,
          requestId: row.requestId,
        })),
      },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
