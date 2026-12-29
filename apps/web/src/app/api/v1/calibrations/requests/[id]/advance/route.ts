import { z } from 'zod';
import { CALIBRATION_STAGES, isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { advanceCalibrationRequestStage } from '@/server/calibration-workflow-service';
import { apiErrorResponse } from '@/server/http';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { isRecentlyReauthenticated } from '@/server/session';

const schema = z.object({
  targetStage: z.enum(CALIBRATION_STAGES),
  notes: z.string().trim().max(2000).nullable().optional(),
  dispatchTrackingRef: z.string().trim().max(120).nullable().optional(),
  intakeCondition: z.string().trim().max(300).nullable().optional(),
  storageLocationNote: z.string().trim().max(200).nullable().optional(),
});

const REAUTH_STAGES = new Set(['TECHNICAL_REVIEWED', 'APPROVED', 'RELEASED']);

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'calibration:record' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, schema);
    // F-016: step-up re-authentication for independent review, approval and release decisions.
    if (REAUTH_STAGES.has(body.targetStage) && !isRecentlyReauthenticated(session)) {
      return apiErrorResponse('REAUTH_REQUIRED', requestId);
    }
    const data = await advanceCalibrationRequestStage(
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
