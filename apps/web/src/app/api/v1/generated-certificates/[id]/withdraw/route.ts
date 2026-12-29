import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { withdrawGeneratedCertificate } from '@/server/certificate-generation-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  reason: z.string().trim().min(1).max(1000),
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'certificate:delete', requireReauth: true },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, schema);
    const data = await withdrawGeneratedCertificate(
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
