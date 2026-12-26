import Image from 'next/image';
import logo from '@/assets/brand/toolcare-logo.png';
import { t } from '@/i18n';

/** Centered card layout used by login, password reset, activation, and MFA screens. */
export function AuthCardLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="bg-bg flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="border-border shadow-card w-full max-w-md rounded-(--radius-card) border bg-white p-6 md:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image src={logo} alt={t('app.name')} priority sizes="220px" className="h-auto w-52" />
          <p className="text-muted mt-3 text-sm">{t('app.tagline')}</p>
        </div>
        {children}
      </div>
    </main>
  );
}
