import { hasPermission } from '@toolcare/domain';
import { AuditLogsClient } from '@/components/admin/audit-logs-client';
import { PageHeader } from '@/components/ui/page-header';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';

export default async function AuditLogsPage() {
  const session = await requireActiveSession('audit:read');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Audit logs" />
      <p className="text-muted -mt-4 text-sm">
        Immutable activity log. Viewing this page is itself recorded in the audit log.
      </p>
      <AuditLogsClient
        canExport={hasPermission(session.user.role, 'audit:export')}
        timeZone={getEnv().APP_TIME_ZONE}
      />
    </div>
  );
}
