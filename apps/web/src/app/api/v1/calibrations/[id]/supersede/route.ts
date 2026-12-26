import { z } from 'zod';
import { CALIBRATION_RESULTS, isIsoDate, isUuid } from '@toolcare/domain';
import { supersedeCalibrationRecord } from '@/server/calibration-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const supersedeSchema = z.object({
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
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'calibration:correct' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, supersedeSchema);
    const data = await supersedeCalibrationRecord(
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
