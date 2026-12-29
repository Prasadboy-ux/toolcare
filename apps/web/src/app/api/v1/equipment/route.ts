import { z } from 'zod';
import { CALIBRATION_WORKFLOW_MODES, EQUIPMENT_STATUSES, isIsoDate } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import { createEquipment, listEquipment } from '@/server/equipment-service';
import { defineApiRoute, parseJsonBody, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional(),
  status: z.enum(EQUIPMENT_STATUSES).optional(),
  departmentId: z.uuid().optional(),
  locationId: z.uuid().optional(),
  categoryId: z.uuid().optional(),
  restrictedOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  sortBy: z
    .enum(['equipmentCode', 'name', 'department', 'location', 'nextDueDate', 'currentStatus'])
    .optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
});

const createSchema = z.object({
  equipmentCode: z.string().trim().min(1).max(60),
  name: z.string().trim().min(2).max(200),
  categoryId: z.uuid(),
  manufacturer: z.string().trim().min(1).max(120),
  model: z.string().trim().min(1).max(120),
  serialNumber: z.string().trim().min(1).max(120),
  departmentId: z.uuid(),
  locationId: z.uuid(),
  ownerUserId: z.uuid().nullable().optional(),
  custodianUserId: z.uuid().nullable().optional(),
  measurementRange: z.string().trim().max(200).nullable().optional(),
  resolution: z.string().trim().max(120).nullable().optional(),
  accuracySpec: z.string().trim().max(200).nullable().optional(),
  purchaseDate: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  calibrationRequired: z.boolean().default(true),
  calibrationIntervalDays: z.number().int().positive().max(3650).nullable().optional(),
  calibrationWorkflowMode: z.enum(CALIBRATION_WORKFLOW_MODES).optional(),
  intervalJustification: z.string().trim().max(2000).nullable().optional(),
  ilacG24ReviewDate: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  acceptanceCriteria: z.string().trim().min(1).max(2000),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'equipment:read' },
  async ({ request, session, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const result = await listEquipment(query, undefined, actorScopeFromSession(session));
    return Response.json(
      {
        data: result.data,
        meta: {
          page: query.page,
          pageSize: query.pageSize,
          total: result.total,
          calibrationDueWindowDays: result.calibrationDueWindowDays,
        },
      },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'equipment:create' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const data = await createEquipment(scopedActor(session, ipAddress, requestId), body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
