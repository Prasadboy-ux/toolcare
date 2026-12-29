import { z } from 'zod';
import { CALIBRATION_WORKFLOW_MODES, isIsoDate, isUuid } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import { getEquipmentById, softDeleteEquipment, updateEquipment } from '@/server/equipment-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const updateSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  categoryId: z.uuid().optional(),
  manufacturer: z.string().trim().min(1).max(120).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  serialNumber: z.string().trim().min(1).max(120).optional(),
  departmentId: z.uuid().optional(),
  locationId: z.uuid().optional(),
  ownerUserId: z.uuid().nullable().optional(),
  custodianUserId: z.uuid().nullable().optional(),
  measurementRange: z.string().trim().max(200).nullable().optional(),
  resolution: z.string().trim().max(120).nullable().optional(),
  accuracySpec: z.string().trim().max(200).nullable().optional(),
  purchaseDate: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  calibrationRequired: z.boolean().optional(),
  calibrationIntervalDays: z.number().int().positive().max(3650).nullable().optional(),
  calibrationWorkflowMode: z.enum(CALIBRATION_WORKFLOW_MODES).optional(),
  intervalJustification: z.string().trim().max(2000).nullable().optional(),
  ilacG24ReviewDate: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  acceptanceCriteria: z.string().trim().min(1).max(2000).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'equipment:read' },
  async ({ params, session, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await getEquipmentById(params.id, undefined, actorScopeFromSession(session));
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'equipment:update' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, updateSchema);
    const data = await updateEquipment(scopedActor(session, ipAddress, requestId), params.id, body);
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const DELETE = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'equipment:delete' },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    await softDeleteEquipment(scopedActor(session, ipAddress, requestId), params.id);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
