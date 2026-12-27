import { z } from 'zod';
import {
  getSystemSecurityAndMaintenanceStatus,
  updateSystemMaintenance,
} from '@/server/admin-security-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const patchSchema = z.object({
  maintenanceMode: z.boolean().optional(),
  maintenanceBanner: z.string().trim().max(300).nullable().optional(),
  markBackupVerifiedNow: z.boolean().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'system:read' },
  async ({ requestId }) => {
    const data = await getSystemSecurityAndMaintenanceStatus();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute(
  { auth: 'session', permission: 'system:backup', requireReauth: true },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, patchSchema);
    const data = await updateSystemMaintenance({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
