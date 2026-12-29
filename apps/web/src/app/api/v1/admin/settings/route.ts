import { z } from 'zod';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { getCompanySettings, updateCompanySettings } from '@/server/settings-service';

const updateSchema = z.object({
  companyName: z.string().trim().min(1).max(150).optional(),
  calibrationDueWindowDays: z.number().int().min(1).max(365).optional(),
  reminderWindowDays: z.array(z.number().int().min(1).max(365)).min(1).max(6).optional(),
  requireCertificateOnCalibration: z.boolean().optional(),
  requireCompetencyForApproval: z.boolean().optional(),
  requireMfaForApproval: z.boolean().optional(),
  retentionYears: z.number().int().min(1).max(50).optional(),
  reminderSendHourLocal: z.number().int().min(0).max(23).optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'settings:read' },
  async ({ requestId }) => {
    const data = await getCompanySettings();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute(
  { auth: 'session', permission: 'settings:update', requireReauth: true },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, updateSchema);
    const data = await updateCompanySettings({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
