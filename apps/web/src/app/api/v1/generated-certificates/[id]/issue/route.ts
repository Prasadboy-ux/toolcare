import { isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { issueCertificate } from '@/server/certificate-generation-service';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'certificate:delete', requireReauth: true },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await issueCertificate(scopedActor(session, ipAddress, requestId), params.id);
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
