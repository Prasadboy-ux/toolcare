import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import { getMaintenanceById, updateMaintenanceRecord } from '@/server/maintenance-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const patchSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().min(1).max(4000).optional(),
  performedByName: z.string().trim().min(1).max(150).optional(),
  findings: z.string().trim().max(4000).nullable().optional(),
  certificateId: z.uuid().nullable().optional(),
  completionStatus: z.enum(['OPEN', 'CANCELLED']).optional(),
});

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'maintenance:read' },
  async ({ params, session, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await getMaintenanceById(params.id, undefined, actorScopeFromSession(session));
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'maintenance:update' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, patchSchema);
    const data = await updateMaintenanceRecord(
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
