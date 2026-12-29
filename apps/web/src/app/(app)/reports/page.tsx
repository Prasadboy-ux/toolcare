import { hasPermission } from '@toolcare/domain';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { DepartmentSummaryTable } from '@/components/reports/department-summary-table';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { actorScopeFromSession } from '@/server/authorization';
import { getDepartmentSummary } from '@/server/dashboard-service';
import { getDb } from '@/server/db';
import { requireActiveSession } from '@/server/page-auth';

export default async function ReportsPage() {
  const session = await requireActiveSession('dashboard:read');
  const scope = actorScopeFromSession(session);
  const db = getDb();

  const [rows, verifiedClauses, totalClauses, approvedBudgets, openNcs, verifiedChains] =
    await Promise.all([
      getDepartmentSummary(db, undefined, scope),
      db.isoComplianceRequirement.count({ where: { implementationStatus: 'VERIFIED' } }),
      db.isoComplianceRequirement.count(),
      db.uncertaintyBudget.count({ where: { status: 'APPROVED' } }),
      db.nonconformity.count({ where: { status: { not: 'CLOSED' } } }),
      db.traceabilityLink.count({ where: { verificationStatus: 'VERIFIED' } }),
    ]);

  const canExport = hasPermission(session.user.role, 'equipment:export');
  const canAuditExport = hasPermission(session.user.role, 'audit:export');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Reports & quality exports"
        subtitle="Real-time department calibration readiness and ISO/IEC 17025 governance metrics sourced directly from database records."
        action={
          canExport || canAuditExport ? (
            <div className="flex flex-wrap gap-2">
              {canExport ? (
                <>
                  <a href="/api/v1/equipment/export.csv" className={buttonClasses('secondary')}>
                    <Download size={16} aria-hidden="true" />
                    Equipment CSV
                  </a>
                  <a
                    href="/api/v1/calibrations/due/export.csv"
                    className={buttonClasses('secondary')}
                  >
                    <Download size={16} aria-hidden="true" />
                    Due schedule CSV
                  </a>
                </>
              ) : null}
              {canAuditExport ? (
                <a href="/api/v1/audit-logs/export.csv" className={buttonClasses('secondary')}>
                  <Download size={16} aria-hidden="true" />
                  Audit trail CSV
                </a>
              ) : null}
            </div>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/compliance"
          className="border-border shadow-card hover:border-royal/40 rounded-(--radius-card) border bg-white p-4 transition-colors"
        >
          <p className="text-muted text-xs">ISO/IEC 17025 verified clauses</p>
          <p className="text-navy mt-1 text-2xl font-semibold tabular-nums">
            {verifiedClauses} / {totalClauses}
          </p>
        </Link>
        <Link
          href="/traceability"
          className="border-border shadow-card hover:border-royal/40 rounded-(--radius-card) border bg-white p-4 transition-colors"
        >
          <p className="text-muted text-xs">Verified SI traceability chains</p>
          <p className="text-navy mt-1 text-2xl font-semibold tabular-nums">
            {verifiedChains.toLocaleString('en-US')}
          </p>
        </Link>
        <Link
          href="/uncertainty"
          className="border-border shadow-card hover:border-royal/40 rounded-(--radius-card) border bg-white p-4 transition-colors"
        >
          <p className="text-muted text-xs">Approved uncertainty budgets</p>
          <p className="text-navy mt-1 text-2xl font-semibold tabular-nums">
            {approvedBudgets.toLocaleString('en-US')}
          </p>
        </Link>
        <Link
          href="/nonconformities"
          className="border-border shadow-card hover:border-royal/40 rounded-(--radius-card) border bg-white p-4 transition-colors"
        >
          <p className="text-muted text-xs">Open nonconformities</p>
          <p
            className={`mt-1 text-2xl font-semibold tabular-nums ${openNcs > 0 ? 'text-status-overdue' : 'text-status-ok'}`}
          >
            {openNcs.toLocaleString('en-US')}
          </p>
        </Link>
      </div>

      <DepartmentSummaryTable rows={rows} />
    </div>
  );
}
