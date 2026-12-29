import { isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { AppError, defineApiRoute } from '@/server/route-guard';
import { verifyTraceabilityLink } from '@/server/traceability-service';

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'traceability:verify' },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await verifyTraceabilityLink(
      scopedActor(session, ipAddress, requestId),
      params.id,
    );
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
