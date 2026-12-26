import { formatDate } from '@toolcare/domain';
import Link from 'next/link';
import { PageHeader } from '@/components/ui/page-header';
import { listInvestigations } from '@/server/calibration-service';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';

export default async function InvestigationsPage() {
  await requireActiveSession('investigation:read');
  const items = await listInvestigations();
  const timeZone = getEnv().APP_TIME_ZONE;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Investigations" />
      <div
        role="region"
        aria-label="Investigations table"
        tabIndex={0}
        className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white"
      >
        <table className="w-full text-left text-sm">
          <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Equipment</th>
              <th className="px-4 py-3 font-medium">Trigger</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Opened</th>
              <th className="px-4 py-3 font-medium">Decision</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-muted px-4 py-8 text-center">
                  No investigations recorded.
                </td>
              </tr>
            ) : (
              items.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-4 py-3">
                    <Link
                      href={`/investigations/${inv.id}`}
                      className="text-royal-strong font-medium hover:underline"
                    >
                      {inv.equipmentCode} — {inv.equipmentName}
                    </Link>
                  </td>
                  <td className="text-navy px-4 py-3">{inv.triggerResult.replace(/_/g, ' ')}</td>
                  <td className="text-navy px-4 py-3 font-medium">{inv.status}</td>
                  <td className="text-muted px-4 py-3 whitespace-nowrap">
                    {formatDate(new Date(inv.openedAt), timeZone)}
                  </td>
                  <td className="text-muted px-4 py-3">
                    {inv.decision ? inv.decision.replace(/_/g, ' ') : 'Pending'}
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
