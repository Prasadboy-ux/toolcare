'use client';

import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { StatusPage } from '@/components/ui/status-page';
import { t } from '@/i18n';

// Error boundary for the application area. It shows no error text or digest (SEC-11).
export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <StatusPage
      icon={TriangleAlert}
      title={t('error.server.title')}
      description={t('error.server.body')}
    >
      <button type="button" onClick={reset} className={buttonClasses('primary')}>
        {t('error.action.retry')}
      </button>
      <Link href="/dashboard" className={buttonClasses('secondary')}>
        {t('error.action.dashboard')}
      </Link>
    </StatusPage>
  );
}
