import { hasPermission } from '@toolcare/domain';
import { MasterDataClient } from '@/components/admin/master-data-client';
import { PageHeader } from '@/components/ui/page-header';
import { requireActiveSession } from '@/server/page-auth';

export default async function DepartmentsPage() {
  const session = await requireActiveSession('department:manage');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Departments" />
      <p className="text-muted -mt-4 text-sm">
        Manage organizational departments and optional department heads for maintenance
        notifications.
      </p>
      <MasterDataClient
        kind="departments"
        singularLabel="department"
        apiBase="/api/v1/departments"
        canReadUsers={hasPermission(session.user.role, 'user:read')}
      />
    </div>
  );
}
