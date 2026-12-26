import { z } from 'zod';
import { buildCsv, isIsoDate } from '@toolcare/domain';
import { listAuditLogsForExport } from '@/server/audit-viewer-service';
import { defineApiRoute, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  actorUserId: z.uuid().optional(),
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(80).optional(),
  entityId: z.string().trim().max(64).optional(),
  from: z.string().refine(isIsoDate, 'must be YYYY-MM-DD').optional(),
  to: z.string().refine(isIsoDate, 'must be YYYY-MM-DD').optional(),
});

/** Audit log export: SUPER_ADMIN only + step-up re-authentication required (AUTH §2.2, §2.5). */
export const GET = defineApiRoute(
  { auth: 'session', permission: 'audit:export', requireReauth: true },
  async ({ request, session, ipAddress, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const rows = await listAuditLogsForExport({ id: session.user.id, ipAddress, requestId }, query);
    const csv = buildCsv(
      [
        'ID',
        'Occurred At (UTC)',
        'Actor',
        'Action',
        'Entity Type',
        'Entity ID',
        'IP',
        'Request ID',
        'Summary',
      ],
      rows.map((r) => [
        r.id,
        r.occurredAt,
        r.actorName ?? 'System',
        r.action,
        r.entityType,
        r.entityId ?? '',
        r.ipAddress ?? '',
        r.requestId ?? '',
        r.summary ? JSON.stringify(r.summary) : '',
      ]),
    );
    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="toolcare-audit-logs.csv"',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        'X-Request-Id': requestId,
      },
    });
  },
);
