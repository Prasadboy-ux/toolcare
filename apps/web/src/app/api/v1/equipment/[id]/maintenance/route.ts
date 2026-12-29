import { z } from 'zod';
import { isIsoDate, isUuid } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import { createMaintenanceRecord, listMaintenanceForEquipment } from '@/server/maintenance-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.object({
  maintenanceType: z.enum(['PREVENTIVE', 'CORRECTIVE']),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(1).max(4000),
  performedByName: z.string().trim().min(1).max(150),
  startedOn: z.string().refine(isIsoDate, 'must be YYYY-MM-DD'),
  findings: z.string().trim().max(4000).nullable().optional(),
  certificateId: z.uuid().nullable().optional(),
});

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'maintenance:read' },
  async ({ params, session, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await listMaintenanceForEquipment(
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

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'maintenance:create' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, createSchema);
    const data = await createMaintenanceRecord(
      scopedActor(session, ipAddress, requestId),
      params.id,
      body,
    );
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
