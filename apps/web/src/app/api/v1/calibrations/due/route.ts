import { listDueCalibrations } from '@/server/calibration-service';
import { defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute(
  { auth: 'session', permission: 'calibration:read' },
  async ({ requestId }) => {
    const result = await listDueCalibrations();
    return Response.json(result, {
      headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId },
    });
  },
);
