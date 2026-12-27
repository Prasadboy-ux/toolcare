import { z } from 'zod';
import { CALIBRATION_STAGES, isUuid } from '@toolcare/domain';
import { advanceCalibrationRequestStage } from '@/server/calibration-workflow-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  targetStage: z.enum(CALIBRATION_STAGES),
  notes: z.string().trim().max(2000).nullable().optional(),
  dispatchTrackingRef: z.string().trim().max(120).nullable().optional(),
  intakeCondition: z.string().trim().max(300).nullable().optional(),
  storageLocationNote: z.string().trim().max(200).nullable().optional(),
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'calibration:record' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, schema);
    const data = await advanceCalibrationRequestStage(
      { id: session.user.id, ipAddress, requestId },
      params.id,
      body,
    );
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
