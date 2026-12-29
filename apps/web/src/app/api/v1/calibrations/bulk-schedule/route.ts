import { z } from 'zod';
import { CALIBRATION_WORKFLOW_MODES, isIsoDate } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { bulkScheduleCalibrations } from '@/server/calibration-workflow-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  equipmentIds: z.array(z.uuid()).min(1).max(100),
  requestedDueDate: z.string().refine(isIsoDate, 'invalid_iso_date'),
  workflowMode: z.enum(CALIBRATION_WORKFLOW_MODES),
  assignedProviderId: z.uuid().nullable().optional(),
  acceptanceRequirements: z.string().trim().min(2).max(2000),
});

export const POST = defineApiRoute(
  { auth: 'session', permission: 'calibration:schedule' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    const data = await bulkScheduleCalibrations(scopedActor(session, ipAddress, requestId), body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
