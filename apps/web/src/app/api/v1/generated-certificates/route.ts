import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import {
  createCertificateDraft,
  listGeneratedCertificates,
} from '@/server/certificate-generation-service';
import { AppError, defineApiRoute, parseJsonBody, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  calibrationRecordId: z.uuid().optional(),
  equipmentId: z.uuid().optional(),
});

const createSchema = z.object({
  calibrationRecordId: z.uuid(),
  certificateNumber: z.string().trim().max(120).nullable().optional(),
  includeConformityStatement: z.boolean().optional(),
  supersedesCertificateId: z.uuid().nullable().optional(),
  reissueReason: z.string().trim().max(1000).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'certificate:read' },
  async ({ request, session, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const data = await listGeneratedCertificates({
      ...query,
      scope: actorScopeFromSession(session),
    });
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'certificate:upload' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    if (!isUuid(body.calibrationRecordId)) throw new AppError('NOT_FOUND');
    const data = await createCertificateDraft(
      scopedActor(session, ipAddress, requestId),
      body.calibrationRecordId,
      body,
    );
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
