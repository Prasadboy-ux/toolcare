import { isUuid } from '@toolcare/domain';
import { notFound, redirect } from 'next/navigation';
import { EquipmentFormClient } from '@/components/equipment/equipment-form-client';
import { PageHeader } from '@/components/ui/page-header';
import { actorScopeFromSession } from '@/server/authorization';
import { getEquipmentById } from '@/server/equipment-service';
import { requireActiveSession } from '@/server/page-auth';
import { AppError } from '@/server/route-guard';

export default async function EditEquipmentPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireActiveSession('equipment:update');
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
    <div className="flex flex-col gap-6">
      <PageHeader title={`Edit ${equipment.equipmentCode}`} />
      <EquipmentFormClient
        initial={{
          id: equipment.id,
          equipmentCode: equipment.equipmentCode,
          name: equipment.name,
          categoryId: equipment.categoryId,
          manufacturer: equipment.manufacturer,
          model: equipment.model,
          serialNumber: equipment.serialNumber,
          departmentId: equipment.departmentId,
          locationId: equipment.locationId,
          calibrationRequired: equipment.calibrationRequired,
          calibrationIntervalDays: equipment.calibrationIntervalDays
            ? String(equipment.calibrationIntervalDays)
            : '',
          calibrationWorkflowMode: equipment.calibrationWorkflowMode,
          intervalJustification: equipment.intervalJustification ?? '',
          ilacG24ReviewDate: equipment.ilacG24ReviewDate ?? '',
          measurementRange: equipment.measurementRange ?? '',
          resolution: equipment.resolution ?? '',
          accuracySpec: equipment.accuracySpec ?? '',
          purchaseDate: equipment.purchaseDate ?? '',
          acceptanceCriteria: equipment.acceptanceCriteria,
          notes: equipment.notes ?? '',
        }}
      />
    </div>
  );
}
