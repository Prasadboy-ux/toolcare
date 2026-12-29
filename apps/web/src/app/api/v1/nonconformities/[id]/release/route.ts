import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { releaseNonconformingEquipment } from '@/server/qms-governance-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  releaseDecision: z.enum([
    'RELEASE_UNRESTRICTED',
    'RELEASE_RESTRICTED',
    'KEEP_OUT_OF_SERVICE',
    'RETIRE',
  ]),
  restrictionText: z.string().trim().max(500).nullable().optional(),
  closureNotes: z.string().trim().min(5).max(2000),
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'nonconformity:approve_release', requireReauth: true },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, schema);
    await releaseNonconformingEquipment(
      scopedActor(session, ipAddress, requestId),
      params.id,
      body,
    );
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
