import { hasPermission } from '@toolcare/domain';
import { EquipmentListClient } from '@/components/equipment/equipment-list-client';
import { PageHeader } from '@/components/ui/page-header';
import { requireActiveSession } from '@/server/page-auth';

export default async function EquipmentListPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string }>;
}) {
  const session = await requireActiveSession('equipment:read');
  const params = await searchParams;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Equipment register" />
      <EquipmentListClient
        canCreate={hasPermission(session.user.role, 'equipment:create')}
        canExport={hasPermission(session.user.role, 'equipment:export')}
        initialSearch={params.search ?? ''}
      />
    </div>
  );
}
