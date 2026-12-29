import { z } from 'zod';
import { CALIBRATION_RESULTS, isIsoDate, isUuid } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import { listCalibrationsForEquipment, recordCalibration } from '@/server/calibration-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.object({
  performedOn: z.string().refine(isIsoDate, 'must be YYYY-MM-DD'),
  nextDueDate: z.string().refine(isIsoDate, 'must be YYYY-MM-DD').nullable().optional(),
  result: z.enum(CALIBRATION_RESULTS),
  restrictionDescription: z.string().trim().max(2000).nullable().optional(),
  performedByType: z.enum(['INTERNAL', 'EXTERNAL']),
  performedByName: z.string().trim().min(1).max(150),
  calibrationStandard: z.string().trim().max(200).nullable().optional(),
  asFoundNotes: z.string().trim().max(2000).nullable().optional(),
  asLeftNotes: z.string().trim().max(2000).nullable().optional(),
  certificateId: z.uuid().nullable().optional(),
  calibrationRequestId: z.uuid().nullable().optional(),
  calibrationProviderId: z.uuid().nullable().optional(),
  certificateNumber: z.string().trim().max(120).nullable().optional(),
  temperatureC: z.number().finite().min(-100).max(200).nullable().optional(),
  humidityPct: z.number().finite().min(0).max(100).nullable().optional(),
  uncertaintySummary: z.string().trim().max(300).nullable().optional(),
  decisionRule: z.string().trim().max(300).nullable().optional(),
  procedureDocId: z.uuid().nullable().optional(),
});

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'calibration:read' },
  async ({ params, session, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await listCalibrationsForEquipment(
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
  { auth: 'session', permission: 'calibration:record' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, createSchema);
    const data = await recordCalibration(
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
