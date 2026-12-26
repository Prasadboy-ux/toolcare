import { isUuid } from '@toolcare/domain';
import { withdrawCertificate } from '@/server/certificates-service';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const DELETE = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'certificate:delete' },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    await withdrawCertificate({ id: session.user.id, ipAddress, requestId }, params.id);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
