import { isUuid, todayInTimeZone } from '@toolcare/domain';
import { notFound } from 'next/navigation';
import { CalibrationFormClient } from '@/components/calibrations/calibration-form-client';
import { PageHeader } from '@/components/ui/page-header';
import { getDb } from '@/server/db';
import { getEnv } from '@/server/env';
import { getEquipmentById } from '@/server/equipment-service';
import { requireActiveSession } from '@/server/page-auth';
import { AppError } from '@/server/route-guard';

export default async function NewCalibrationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireActiveSession('calibration:record');
  const { id } = await params;
  if (!isUuid(id)) notFound();

  let equipment;
  try {
    equipment = await getEquipmentById(id);
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_FOUND') notFound();
    throw error;
  }

  const certs = await getDb().certificate.findMany({
    where: { deletedAt: null, OR: [{ equipmentId: id }, { equipmentId: null }] },
    select: { id: true, originalFilename: true },
    orderBy: { uploadedAt: 'desc' },
    take: 50,
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Record calibration" />
      <CalibrationFormClient
        mode="create"
        equipmentId={equipment.id}
        equipmentCode={equipment.equipmentCode}
        equipmentName={equipment.name}
        defaultDate={todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE)}
        certificates={certs}
      />
    </div>
  );
}
