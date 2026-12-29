import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { approveCertificateDraft } from '@/server/certificate-generation-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'calibration:correct', requireReauth: true },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, schema);
    const data = await approveCertificateDraft(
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
