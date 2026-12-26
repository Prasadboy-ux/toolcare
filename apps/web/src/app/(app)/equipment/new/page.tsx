import { EquipmentFormClient } from '@/components/equipment/equipment-form-client';
import { PageHeader } from '@/components/ui/page-header';
import { requireActiveSession } from '@/server/page-auth';

export default async function NewEquipmentPage() {
  await requireActiveSession('equipment:create');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Add equipment" />
      <EquipmentFormClient />
    </div>
  );
}
