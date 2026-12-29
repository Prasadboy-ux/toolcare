import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { retireEquipment } from '@/server/equipment-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'equipment:delete', requireReauth: true },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, schema);
    const data = await retireEquipment(
      scopedActor(session, ipAddress, requestId),
      params.id,
      body.reason,
    );
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
