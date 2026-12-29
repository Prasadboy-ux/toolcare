import { isUuid } from '@toolcare/domain';
import { actorScopeFromSession } from '@/server/authorization';
import { listEquipmentStatusHistory } from '@/server/equipment-service';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'equipment:read' },
  async ({ params, session, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await listEquipmentStatusHistory(
      params.id,
      undefined,
      actorScopeFromSession(session),
    );
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
