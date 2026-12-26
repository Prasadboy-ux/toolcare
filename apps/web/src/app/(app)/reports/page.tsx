import { hasPermission } from '@toolcare/domain';
import { Download } from 'lucide-react';
import { DepartmentSummaryTable } from '@/components/reports/department-summary-table';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { getDepartmentSummary } from '@/server/dashboard-service';
import { requireActiveSession } from '@/server/page-auth';

export default async function ReportsPage() {
  const session = await requireActiveSession('dashboard:read');
  const rows = await getDepartmentSummary();
  const canExport = hasPermission(session.user.role, 'equipment:export');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Reports & exports"
        action={
          canExport ? (
            <div className="flex flex-wrap gap-2">
              <a href="/api/v1/equipment/export.csv" className={buttonClasses('secondary')}>
                <Download size={16} aria-hidden="true" />
                Equipment CSV
              </a>
              <a href="/api/v1/calibrations/due/export.csv" className={buttonClasses('secondary')}>
                <Download size={16} aria-hidden="true" />
                Due schedule CSV
              </a>
            </div>
          ) : undefined
        }
      />
      <DepartmentSummaryTable rows={rows} />
    </div>
  );
}
