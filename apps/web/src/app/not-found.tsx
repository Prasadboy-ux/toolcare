import { FileQuestion } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import logo from '@/assets/brand/toolcare-logo.png';
import { buttonClasses } from '@/components/ui/button';
import { StatusPage } from '@/components/ui/status-page';
import { t } from '@/i18n';

export const metadata = { title: t('error.notFound.title') };

export default function NotFound() {
  return (
    <main className="min-h-dvh px-4 pt-12">
      <Image src={logo} alt={t('app.name')} sizes="240px" className="mx-auto h-auto w-60" />
      <StatusPage
        icon={FileQuestion}
        title={t('error.notFound.title')}
        description={t('error.notFound.body')}
      >
        <Link href="/dashboard" className={buttonClasses('primary')}>
          {t('error.action.dashboard')}
        </Link>
      </StatusPage>
    </main>
  );
}
