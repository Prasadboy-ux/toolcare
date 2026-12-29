import { isUuid } from '@toolcare/domain';
import { actorScopeFromSession } from '@/server/authorization';
import { getGeneratedCertificateById } from '@/server/certificate-generation-service';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'certificate:read' },
  async ({ params, session, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await getGeneratedCertificateById(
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
