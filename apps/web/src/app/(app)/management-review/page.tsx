import type { Metadata } from 'next';
import { hasPermission } from '@toolcare/domain';
import { PageHeader } from '@/components/ui/page-header';
import { GovernanceClient } from '@/components/v2/governance-client';
import { requireActiveSession } from '@/server/page-auth';
import { listGovernanceData } from '@/server/qms-governance-service';

export const metadata: Metadata = { title: 'Management review' };

export default async function ManagementReviewPage() {
  const session = await requireActiveSession('governance:read');
  const data = await listGovernanceData();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Management review &amp; improvement (ISO 8.6, 8.9)"
        subtitle="Record periodic laboratory management reviews covering ISO 8.9.2 inputs, resource adequacy, and authorized improvement outputs."
      />
      <GovernanceClient
        mode="reviews"
        initialData={data}
        canManage={hasPermission(session.user.role, 'governance:manage')}
        canApprove={hasPermission(session.user.role, 'governance:approve')}
      />
    </div>
  );
}
