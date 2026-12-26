import { EQUIPMENT_STATUSES, hasPermission, isUuid, type EquipmentStatus } from '@toolcare/domain';
import { EquipmentListClient } from '@/components/equipment/equipment-list-client';
import { PageHeader } from '@/components/ui/page-header';
import { requireActiveSession } from '@/server/page-auth';

function parseStatus(value?: string): EquipmentStatus | '' {
  if (!value) return '';
  return (EQUIPMENT_STATUSES as readonly string[]).includes(value)
    ? (value as EquipmentStatus)
    : '';
}

function parseUuid(value?: string): string {
  return value && isUuid(value) ? value : '';
}

export default async function EquipmentListPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    status?: string;
    departmentId?: string;
    locationId?: string;
    categoryId?: string;
    restrictedOnly?: string;
  }>;
}) {
  const session = await requireActiveSession('equipment:read');
  const params = await searchParams;
  const restrictedOnly =
    params.restrictedOnly === 'true'
      ? 'true'
      : params.restrictedOnly === 'false'
        ? 'false'
        : '';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Equipment register" />
      <EquipmentListClient
        canCreate={hasPermission(session.user.role, 'equipment:create')}
        canExport={hasPermission(session.user.role, 'equipment:export')}
        initialSearch={params.search ?? ''}
        initialStatus={parseStatus(params.status)}
        initialDepartmentId={parseUuid(params.departmentId)}
        initialLocationId={parseUuid(params.locationId)}
        initialCategoryId={parseUuid(params.categoryId)}
        initialRestrictedOnly={restrictedOnly}
      />
    </div>
  );
}
