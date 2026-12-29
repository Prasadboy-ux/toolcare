import { hasPermission, isUuid } from '@toolcare/domain';
import { notFound, redirect } from 'next/navigation';
import { EquipmentDetailClient } from '@/components/equipment/equipment-detail-client';
import { actorScopeFromSession } from '@/server/authorization';
import { getEnv } from '@/server/env';
import { getEquipmentById } from '@/server/equipment-service';
import { requireActiveSession } from '@/server/page-auth';
import { AppError } from '@/server/route-guard';

export default async function EquipmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireActiveSession('equipment:read');
  const { id } = await params;
  if (!isUuid(id)) notFound();

  let equipment;
  try {
    equipment = await getEquipmentById(id, undefined, actorScopeFromSession(session));
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_FOUND') notFound();
    if (error instanceof AppError && error.code === 'FORBIDDEN') redirect('/403');
    throw error;
  }

  return (
    <EquipmentDetailClient
      equipment={equipment}
      canUpdate={hasPermission(session.user.role, 'equipment:update')}
      canDelete={hasPermission(session.user.role, 'equipment:delete')}
      canRecordCalibration={hasPermission(session.user.role, 'calibration:record')}
      canCreateMaintenance={hasPermission(session.user.role, 'maintenance:create')}
      canReadInvestigations={hasPermission(session.user.role, 'investigation:read')}
      timeZone={getEnv().APP_TIME_ZONE}
    />
  );
}
