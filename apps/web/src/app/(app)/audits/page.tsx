import type { Metadata } from 'next';
import { hasPermission } from '@toolcare/domain';
import { PageHeader } from '@/components/ui/page-header';
import { GovernanceClient } from '@/components/v2/governance-client';
import { requireActiveSession } from '@/server/page-auth';
import { listGovernanceData } from '@/server/qms-governance-service';

export const metadata: Metadata = { title: 'Internal audits & risks' };

export default async function AuditsPage() {
  const session = await requireActiveSession('governance:read');
  const data = await listGovernanceData();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Internal audits &amp; risk register (ISO 8.5, 8.8)"
        subtitle="Plan internal ISO/IEC 17025 audits, evaluate organizational risks and opportunities, and approve audit closures."
      />
      <GovernanceClient
        mode="audits"
        initialData={data}
        canManage={hasPermission(session.user.role, 'governance:manage')}
        canApprove={hasPermission(session.user.role, 'governance:approve')}
      />
    </div>
  );
}
