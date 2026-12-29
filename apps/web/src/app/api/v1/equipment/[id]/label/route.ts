import { NextResponse } from 'next/server';
import * as QRCode from 'qrcode';
import { isUuid } from '@toolcare/domain';
import { actorScopeFromSession } from '@/server/authorization';
import { getEnv } from '@/server/env';
import { getEquipmentById } from '@/server/equipment-service';
import { AppError, defineApiRoute } from '@/server/route-guard';

/** Returns printable QR identification SVG and metadata for an equipment asset (Phase 3 / ISO 6.4). */
export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'equipment:read' },
  async ({ params, session, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const equipment = await getEquipmentById(params.id, undefined, actorScopeFromSession(session));
    const appUrl = getEnv().APP_URL.replace(/\/+$/, '');
    const qrPayload = `${appUrl}/equipment/${equipment.id}`;
    const qrSvg = await QRCode.toString(qrPayload, {
      type: 'svg',
      margin: 1,
      width: 196,
      color: { dark: '#172033', light: '#ffffff' },
    });

    return NextResponse.json(
      {
        data: {
          equipmentId: equipment.id,
          equipmentCode: equipment.equipmentCode,
          name: equipment.name,
          manufacturer: equipment.manufacturer,
          model: equipment.model,
          serialNumber: equipment.serialNumber,
          departmentName: equipment.departmentName,
          locationName: equipment.locationName,
          currentStatus: equipment.currentStatus,
          nextDueDate: equipment.nextDueDate,
          qrPayload,
          qrSvg,
        },
      },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
