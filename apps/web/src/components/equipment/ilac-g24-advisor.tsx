'use client';

import { RefreshCw, Sliders } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatCalendarDate } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { apiRequest } from '@/lib/api-client';

interface IlacG24Response {
  equipmentId: string;
  equipmentCode: string;
  currentIntervalDays: number | null;
  intervalJustification: string | null;
  ilacG24ReviewDate: string | null;
  historySampleSize: number;
  action: 'SHORTEN' | 'MAINTAIN' | 'EXTEND_CANDIDATE';
  recommendedDays: number;
  technicalRationale: string;
}

const ACTION_STYLES: Record<IlacG24Response['action'], string> = {
  SHORTEN: 'bg-status-overdue-bg text-status-overdue',
  MAINTAIN: 'bg-status-ok-bg text-status-ok',
  EXTEND_CANDIDATE: 'bg-status-due-bg text-status-due',
};

const ACTION_LABELS: Record<IlacG24Response['action'], string> = {
  SHORTEN: 'SHORTEN INTERVAL',
  MAINTAIN: 'MAINTAIN INTERVAL',
  EXTEND_CANDIDATE: 'EXTEND CANDIDATE',
};

/**
 * Live ILAC G24:2022 interval review card sourced from database calibration history.
 * Provides advisory review recommendations only; never silently alters intervals.
 */
export function IlacG24Advisor({ equipmentId }: { equipmentId: string }) {
  const [data, setData] = useState<IlacG24Response | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void apiRequest<{ data: IlacG24Response }>(`/api/v1/equipment/${equipmentId}/ilac-g24`).then(
      (res) => {
        if (cancelled) return;
        setLoading(false);
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        setError(null);
        setData(res.data.data);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [equipmentId, reloadTick]);

  function refresh() {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }

  return (
    <section
      aria-label="ILAC G24 calibration interval advisor"
      className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sliders size={18} className="text-royal-strong" aria-hidden="true" />
          <div>
            <h2 className="text-navy text-sm font-semibold">
              ILAC G24:2022 interval review guidance
            </h2>
            <p className="text-muted text-xs">
              Advisory interval check using recorded non-superseded calibration stability history.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          className={buttonClasses('secondary')}
        >
          <RefreshCw size={14} aria-hidden="true" />
          Refresh analysis
        </button>
      </div>

      {loading ? (
        <div className="animate-pulse space-y-2 py-2" aria-busy="true">
          <div className="bg-bg h-4 w-48 rounded" />
          <div className="bg-bg h-12 w-full rounded" />
        </div>
      ) : error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : data ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${ACTION_STYLES[data.action]}`}
            >
              Recommendation: {ACTION_LABELS[data.action]}
            </span>
            <span className="text-navy text-sm font-medium tabular-nums">
              Current:{' '}
              {data.currentIntervalDays !== null
                ? `${data.currentIntervalDays.toLocaleString('en-US')} d`
                : 'Unset'}{' '}
              → Suggested: {data.recommendedDays.toLocaleString('en-US')} d
            </span>
            <span className="text-muted text-xs tabular-nums">
              History sample: {data.historySampleSize} calibration(s)
            </span>
          </div>

          <p className="bg-bg text-navy rounded-lg p-3 text-xs leading-relaxed">
            {data.technicalRationale}
          </p>

          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-muted">Next G24 review date</dt>
              <dd className="text-navy mt-0.5 font-medium">
                {data.ilacG24ReviewDate ? formatCalendarDate(data.ilacG24ReviewDate) : 'Not set'}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Documented technical justification</dt>
              <dd className="text-navy mt-0.5">
                {data.intervalJustification ?? 'None documented yet (edit equipment to record).'}
              </dd>
            </div>
          </dl>
        </div>
      ) : null}
    </section>
  );
}
