import { hasPermission } from '@toolcare/domain';
import { DocumentsClient } from '@/components/documents/documents-client';
import { PageHeader } from '@/components/ui/page-header';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';

export default async function DocumentsPage() {
  const session = await requireActiveSession('certificate:read');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Certificates" />
      <p className="text-muted -mt-4 text-sm">
        Calibration and maintenance certificates stored privately outside the web root. Uploading a
        certificate never changes equipment status.
      </p>
      <DocumentsClient
        canUpload={hasPermission(session.user.role, 'certificate:upload')}
        canDelete={hasPermission(session.user.role, 'certificate:delete')}
        timeZone={getEnv().APP_TIME_ZONE}
      />
    </div>
  );
}
