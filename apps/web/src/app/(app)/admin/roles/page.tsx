import type { Metadata } from 'next';
import { RolesMatrixClient } from '@/components/admin/roles-matrix-client';
import { PageHeader } from '@/components/ui/page-header';
import { getRolePermissionOverview } from '@/server/admin-security-service';
import { requireActiveSession } from '@/server/page-auth';

export const metadata: Metadata = { title: 'Roles & permissions' };

export default async function AdminRolesPage() {
  await requireActiveSession('user:read');
  const overview = await getRolePermissionOverview();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Roles & permission management"
        subtitle="Server-enforced RBAC definitions from PostgreSQL role mappings aligned to @toolcare/domain PERMISSION_MATRIX."
      />
      <RolesMatrixClient roles={overview.roles} permissions={overview.permissions} />
    </div>
  );
}
