import Image from 'next/image';
import Link from 'next/link';
import type { Permission, RoleName } from '@toolcare/domain';
import logo from '@/assets/brand/toolcare-logo.png';
import mark from '@/assets/brand/toolcare-mark.png';
import { t } from '@/i18n';
import { MobileMenu } from './mobile-menu';
import { SidebarNav } from './sidebar-nav';
import { TopBarActions } from './top-bar-actions';

interface AppShellProps {
  companyName: string;
  user: {
    readonly fullName: string;
    readonly role: RoleName;
    readonly permissions: readonly Permission[];
  };
  children: React.ReactNode;
}

/**
 * Authenticated application shell (DESIGN_SPECIFICATION.md §1–§2).
 *   < 768 px     sidebar becomes a bottom sheet opened from the top bar
 *   768-1199 px  sidebar shows icons only
 *   >= 1200 px   full sidebar
 */
export function AppShell({ companyName, user, children }: AppShellProps) {
  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="bg-royal absolute start-2 top-2 z-50 -translate-y-20 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-transform duration-150 ease-out focus-visible:translate-y-0"
      >
        {t('a11y.skipToContent')}
      </a>

      <aside className="bg-navy fixed inset-y-0 start-0 z-30 hidden w-[4.5rem] flex-col overflow-y-auto [scrollbar-width:none] md:flex xl:w-64 [&::-webkit-scrollbar]:hidden">
        <div className="flex h-14 shrink-0 items-center border-b border-white/10 px-3">
          <Link
            href="/dashboard"
            className="flex h-10 w-full items-center justify-center rounded-lg bg-white px-1 xl:px-3"
          >
            <Image
              src={logo}
              alt={t('app.name')}
              priority
              sizes="160px"
              className="hidden h-7 w-auto xl:block"
            />
            <Image
              src={mark}
              alt={t('app.name')}
              priority
              sizes="36px"
              className="h-7 w-auto xl:hidden"
            />
          </Link>
        </div>
        <SidebarNav variant="rail" permissions={user.permissions} />
      </aside>

      <div className="md:ps-[4.5rem] xl:ps-64">
        <header className="border-border sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-white px-4 md:px-6 xl:px-8">
          <MobileMenu permissions={user.permissions} />
          <Image
            src={mark}
            alt=""
            aria-hidden="true"
            sizes="32px"
            className="h-8 w-auto md:hidden"
          />
          <p className="text-muted truncate text-sm font-medium">{companyName}</p>
          <TopBarActions fullName={user.fullName} role={user.role} />
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[90rem] px-4 py-6 md:px-6 md:py-8 xl:px-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
