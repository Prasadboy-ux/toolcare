import { z } from 'zod';
import { CALIBRATION_WORKFLOW_MODES, isIsoDate } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import {
  createCalibrationRequest,
  listCalibrationRequests,
} from '@/server/calibration-workflow-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.object({
  equipmentId: z.uuid(),
  workflowMode: z.enum(CALIBRATION_WORKFLOW_MODES).optional(),
  assignedProviderId: z.uuid().nullable().optional(),
  requestedDueDate: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  acceptanceRequirements: z.string().trim().min(2).max(2000),
  samplingRequired: z.boolean().optional(),
  samplingNotes: z.string().trim().max(1000).nullable().optional(),
  intakeCondition: z.string().trim().max(300).nullable().optional(),
  storageLocationNote: z.string().trim().max(200).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'calibration:read' },
  async ({ session, requestId }) => {
    const data = await listCalibrationRequests({ scope: actorScopeFromSession(session) });
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'calibration:schedule' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const created = await createCalibrationRequest(
      scopedActor(session, ipAddress, requestId),
      body,
    );
    return Response.json(
      { data: created },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
