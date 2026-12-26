import { isUuid } from '@toolcare/domain';
import { listEquipmentStatusHistory } from '@/server/equipment-service';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'equipment:read' },
  async ({ params, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await listEquipmentStatusHistory(params.id);
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
