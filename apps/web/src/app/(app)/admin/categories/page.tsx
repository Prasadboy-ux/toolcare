import { MasterDataClient } from '@/components/admin/master-data-client';
import { PageHeader } from '@/components/ui/page-header';
import { requireActiveSession } from '@/server/page-auth';

export default async function CategoriesPage() {
  await requireActiveSession('category:manage');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Equipment categories" />
      <p className="text-muted -mt-4 text-sm">
        Manage instrument categories used to classify measuring equipment.
      </p>
      <MasterDataClient kind="categories" singularLabel="category" apiBase="/api/v1/categories" />
    </div>
  );
}
