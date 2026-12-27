import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import {
  addMeasurementObservation,
  listMeasurementObservations,
} from '@/server/calibration-workflow-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.object({
  pointLabel: z.string().trim().min(1).max(100),
  nominalValue: z.number().finite(),
  measuredValue: z.number().finite(),
  unit: z.string().trim().min(1).max(40),
  toleranceMin: z.number().finite().nullable().optional(),
  toleranceMax: z.number().finite().nullable().optional(),
  expandedUncertainty: z.number().finite().min(0).nullable().optional(),
  passed: z.boolean(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'calibration:read' },
  async ({ params, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await listMeasurementObservations(params.id);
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
    const data = await addMeasurementObservation(
      { id: session.user.id, ipAddress, requestId },
      params.id,
      body,
    );
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
