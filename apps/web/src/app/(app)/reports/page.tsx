import { hasPermission } from '@toolcare/domain';
import { Download } from 'lucide-react';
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

      <div
        role="region"
        aria-label="Department summary table"
        tabIndex={0}
        className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white"
      >
        <table className="w-full text-left text-sm">
          <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Department</th>
              <th className="px-4 py-3 font-medium">Total</th>
              <th className="px-4 py-3 font-medium">Available</th>
              <th className="px-4 py-3 font-medium">Due soon</th>
              <th className="px-4 py-3 font-medium">Overdue</th>
              <th className="px-4 py-3 font-medium">Maintenance</th>
              <th className="px-4 py-3 font-medium">Out of service</th>
              <th className="px-4 py-3 font-medium">In-schedule rate</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-muted px-4 py-8 text-center">
                  No departments configured.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.departmentId}>
                  <td className="text-navy px-4 py-3 font-medium">{r.departmentName}</td>
                  <td className="text-navy px-4 py-3 tabular-nums">{r.total}</td>
                  <td className="text-navy px-4 py-3 tabular-nums">{r.available}</td>
                  <td className="text-navy px-4 py-3 tabular-nums">{r.dueSoon}</td>
                  <td className="text-navy px-4 py-3 tabular-nums">{r.overdue}</td>
                  <td className="text-navy px-4 py-3 tabular-nums">{r.underMaintenance}</td>
                  <td className="text-navy px-4 py-3 tabular-nums">{r.outOfService}</td>
                  <td className="text-navy px-4 py-3 tabular-nums">
                    {r.onTimePct === null ? 'n/a' : `${r.onTimePct.toFixed(1)}%`}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
