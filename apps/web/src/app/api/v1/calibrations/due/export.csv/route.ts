import { buildCsv } from '@toolcare/domain';
import { actorScopeFromSession } from '@/server/authorization';
import { writeAuditLog } from '@/server/audit';
import { listDueCalibrations } from '@/server/calibration-service';
import { getDb } from '@/server/db';
import { defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute(
  { auth: 'session', permission: 'equipment:export' },
  async ({ session, ipAddress, requestId }) => {
    const { data } = await listDueCalibrations({ scope: actorScopeFromSession(session) });
    const csv = buildCsv(
      ['Equipment Code', 'Name', 'Department', 'Location', 'Next Due Date', 'Status', 'Restricted'],
      data.map((row) => [
        row.equipmentCode,
        row.name,
        row.departmentName,
        row.locationName,
        row.nextDueDate,
        row.currentStatus,
        row.restrictedUse ? 'YES' : 'NO',
      ]),
    );
    await getDb().$transaction(async (tx) => {
      await writeAuditLog(tx, {
        actorUserId: session.user.id,
        action: 'EXPORT_CSV',
        entityType: 'calibration_due',
        ipAddress,
        requestId,
        summary: { rowCount: data.length },
      });
    });
    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="toolcare-calibrations-due.csv"',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        'X-Request-Id': requestId,
      },
    });
  },
);
