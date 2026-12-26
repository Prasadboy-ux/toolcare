import { z } from 'zod';
import { isIsoDate } from '@toolcare/domain';
import { listAuditLogs } from '@/server/audit-viewer-service';
import { defineApiRoute, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  actorUserId: z.uuid().optional(),
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(80).optional(),
  entityId: z.string().trim().max(64).optional(),
  from: z.string().refine(isIsoDate, 'must be YYYY-MM-DD').optional(),
  to: z.string().refine(isIsoDate, 'must be YYYY-MM-DD').optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'audit:read' },
  async ({ request, session, ipAddress, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const result = await listAuditLogs({ id: session.user.id, ipAddress, requestId }, query);
    return Response.json(
      {
        data: result.data,
        meta: { page: query.page, pageSize: query.pageSize, total: result.total },
      },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
