import type { Metadata } from 'next';
import { hasPermission } from '@toolcare/domain';
import { PageHeader } from '@/components/ui/page-header';
import { SuppliersClient } from '@/components/v2/suppliers-client';
import { requireActiveSession } from '@/server/page-auth';
import { listSuppliers } from '@/server/traceability-service';

export const metadata: Metadata = { title: 'Supplier management' };

export default async function SuppliersPage() {
  const session = await requireActiveSession('supplier:read');
  const suppliers = await listSuppliers();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="External calibration suppliers (ISO 6.6)"
        subtitle="Manage provider evaluation, ILAC/MRA accreditation body status, verified CMC scopes, and supplier re-qualification."
      />
      <SuppliersClient
        initialSuppliers={suppliers}
        canManage={hasPermission(session.user.role, 'supplier:manage')}
        canQualify={hasPermission(session.user.role, 'supplier:qualify')}
      />
    </div>
  );
}
