import { hasPermission } from '@toolcare/domain';
import { ControlledDocumentsClient } from '@/components/documents/controlled-documents-client';
import { PageHeader } from '@/components/ui/page-header';
import { actorScopeFromSession } from '@/server/authorization';
import { getDb } from '@/server/db';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';
import { listControlledDocuments } from '@/server/qms-governance-service';

export default async function ControlledDocumentsPage() {
  const session = await requireActiveSession('document:read');
  const docs = await listControlledDocuments({
    db: getDb(),
    scope: actorScopeFromSession(session),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Controlled document management"
        subtitle="Manage SOPs, calibration procedures, work instructions, immutable approved revisions, SHA-256 checksums, and obsolescence control (ISO 8.2, 8.3, 8.4)."
      />
      <ControlledDocumentsClient
        initialDocs={docs}
        canCreate={hasPermission(session.user.role, 'document:create')}
        canApprove={hasPermission(session.user.role, 'document:approve')}
        timeZone={getEnv().APP_TIME_ZONE}
      />
    </div>
  );
}
