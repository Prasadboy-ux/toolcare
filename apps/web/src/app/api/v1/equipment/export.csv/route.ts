import { z } from 'zod';
import { EQUIPMENT_STATUSES, buildCsv } from '@toolcare/domain';
import { actorScopeFromSession } from '@/server/authorization';
import { writeAuditLog } from '@/server/audit';
import { getDb } from '@/server/db';
import { listAllEquipmentForExport } from '@/server/equipment-service';
import { defineApiRoute, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(EQUIPMENT_STATUSES).optional(),
  departmentId: z.uuid().optional(),
  locationId: z.uuid().optional(),
  categoryId: z.uuid().optional(),
  restrictedOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'equipment:export' },
  async ({ request, session, ipAddress, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const items = await listAllEquipmentForExport(query, undefined, actorScopeFromSession(session));

    const csv = buildCsv(
      [
        'Equipment Code',
        'Name',
        'Category',
        'Manufacturer',
        'Model',
        'Serial Number',
        'Department',
        'Location',
        'Status',
        'Restricted Use',
        'Restriction Text',
        'Calibration Required',
        'Interval Days',
        'Last Calibration',
        'Next Due Date',
      ],
      items.map((item) => [
        item.equipmentCode,
        item.name,
        item.categoryName,
        item.manufacturer,
        item.model,
        item.serialNumber,
        item.departmentName,
        item.locationName,
        item.currentStatus,
        item.restrictedUse ? 'YES' : 'NO',
        item.restrictionText ?? '',
        item.calibrationRequired ? 'YES' : 'NO',
        item.calibrationIntervalDays ?? '',
        item.lastCalibrationDate ?? '',
        item.nextDueDate ?? '',
      ]),
    );

    await getDb().$transaction(async (tx) => {
      await writeAuditLog(tx, {
        actorUserId: session.user.id,
        action: 'EXPORT_CSV',
        entityType: 'equipment',
        ipAddress,
        requestId,
        summary: { rowCount: items.length },
      });
    });

    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="toolcare-equipment.csv"',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        'X-Request-Id': requestId,
      },
    });
  },
);
