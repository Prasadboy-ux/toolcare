import { MasterDataClient } from '@/components/admin/master-data-client';
import { PageHeader } from '@/components/ui/page-header';
import { requireActiveSession } from '@/server/page-auth';

export default async function LocationsPage() {
  await requireActiveSession('location:manage');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Locations" />
      <p className="text-muted -mt-4 text-sm">
        Manage laboratories, bays and storage rooms where measuring instruments are kept.
      </p>
      <MasterDataClient kind="locations" singularLabel="location" apiBase="/api/v1/locations" />
    </div>
  );
}
