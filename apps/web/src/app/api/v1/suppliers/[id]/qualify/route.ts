import { z } from 'zod';
import { SUPPLIER_QUALIFICATION_STATUSES, isIsoDate, isUuid } from '@toolcare/domain';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { qualifySupplier } from '@/server/traceability-service';

const schema = z.object({
  qualificationStatus: z.enum(SUPPLIER_QUALIFICATION_STATUSES),
  performanceScore: z.number().int().min(0).max(100).nullable().optional(),
  nextEvaluationOn: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'supplier:qualify', requireReauth: true },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, schema);
    await qualifySupplier({ id: session.user.id, ipAddress, requestId }, params.id, body);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
