import { isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { withdrawCertificate } from '@/server/certificates-service';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const DELETE = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'certificate:delete' },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    await withdrawCertificate(scopedActor(session, ipAddress, requestId), params.id);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
