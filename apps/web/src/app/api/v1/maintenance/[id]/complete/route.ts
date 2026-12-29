import { z } from 'zod';
import { isIsoDate, isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { completeMaintenanceRecord } from '@/server/maintenance-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const completeSchema = z.object({
  completedOn: z.string().refine(isIsoDate, 'must be YYYY-MM-DD'),
  findings: z.string().trim().max(4000).nullable().optional(),
  certificateId: z.uuid().nullable().optional(),
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'maintenance:complete' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, completeSchema);
    const data = await completeMaintenanceRecord(
      scopedActor(session, ipAddress, requestId),
      params.id,
      body,
    );
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
