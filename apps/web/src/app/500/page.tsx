import { TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import logo from '@/assets/brand/toolcare-logo.png';
import { buttonClasses } from '@/components/ui/button';
import { StatusPage } from '@/components/ui/status-page';
import { t } from '@/i18n';

export const metadata: Metadata = { title: t('error.server.title') };

// PAGE_INVENTORY /500: the page users land on after an unexpected error.
export default function ServerErrorPage() {
  return (
    <main className="min-h-dvh px-4 pt-12">
      <Image src={logo} alt={t('app.name')} sizes="240px" className="mx-auto h-auto w-60" />
      <StatusPage
        icon={TriangleAlert}
        title={t('error.server.title')}
        description={t('error.server.body')}
      >
        <Link href="/dashboard" className={buttonClasses('primary')}>
          {t('error.action.dashboard')}
        </Link>
      </StatusPage>
    </main>
  );
}
