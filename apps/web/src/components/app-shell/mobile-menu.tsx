'use client';

import { Menu, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Permission } from '@toolcare/domain';
import { t } from '@/i18n';
import { SidebarNav } from './sidebar-nav';

/**
 * Mobile navigation as a bottom sheet (DESIGN_SPECIFICATION §2). Built on native <dialog>.
 */
export function MobileMenu({ permissions }: { permissions: readonly Permission[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const query = window.matchMedia('(min-width: 768px)');
    const closeOnWide = (event: MediaQueryListEvent) => {
      if (event.matches) dialogRef.current?.close();
    };
    query.addEventListener('change', closeOnWide);
    return () => query.removeEventListener('change', closeOnWide);
  }, []);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t('a11y.openMenu')}
        onClick={() => dialogRef.current?.showModal()}
        className="border-input text-navy hover:bg-bg inline-flex size-11 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 ease-out md:hidden"
      >
        <Menu size={20} aria-hidden="true" />
      </button>

      <dialog
        ref={dialogRef}
        aria-label={t('a11y.primaryNavigation')}
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current?.close();
        }}
        className="sheet bg-navy fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-2xl p-0 text-white md:hidden"
      >
        <div className="flex items-center justify-between px-4 pt-4">
          <span className="text-lg font-semibold">{t('app.name')}</span>
          <button
            type="button"
            aria-label={t('a11y.closeMenu')}
            onClick={() => dialogRef.current?.close()}
            className="inline-flex size-11 items-center justify-center rounded-lg text-white/85 transition-colors duration-150 ease-out hover:bg-white/10 hover:text-white"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <SidebarNav
          variant="sheet"
          permissions={permissions}
          onNavigate={() => dialogRef.current?.close()}
        />
      </dialog>
    </>
  );
}
