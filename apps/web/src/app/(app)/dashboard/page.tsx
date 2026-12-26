import { LayoutDashboard } from 'lucide-react';
import type { Metadata } from 'next';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { t } from '@/i18n';

export const metadata: Metadata = { title: t('dashboard.title') };

/**
 * Phase P1 placeholder. No numbers are shown on purpose: every dashboard figure must be computed
 * from database records (DASHBOARD_DESIGN section 1), and that query layer arrives in phase P8.
 */
export default function DashboardPage() {
  return (
    <>
      <PageHeader title={t('dashboard.title')} />
      <EmptyState
        icon={LayoutDashboard}
        title={t('dashboard.empty.title')}
        description={t('dashboard.empty.body')}
      />
    </>
  );
}
