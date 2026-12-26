import { ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { StatusPage } from '@/components/ui/status-page';
import { t } from '@/i18n';

export const metadata: Metadata = { title: t('error.forbidden.title') };

export default function ForbiddenPage() {
  return (
    <StatusPage
      icon={ShieldAlert}
      title={t('error.forbidden.title')}
      description={t('error.forbidden.body')}
    >
      <Link href="/dashboard" className={buttonClasses('primary')}>
        {t('error.action.dashboard')}
      </Link>
    </StatusPage>
  );
}
