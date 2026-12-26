'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { t } from '@/i18n';
import { isActivePath } from '@/lib/nav-active';
import { NAV_GROUPS } from './nav-config';

interface SidebarNavProps {
  /** `rail`: desktop sidebar, collapses to icons on tablets. `sheet`: always full labels. */
  variant: 'rail' | 'sheet';
  onNavigate?: () => void;
}

export function SidebarNav({ variant, onNavigate }: SidebarNavProps) {
  const pathname = usePathname();
  const isRail = variant === 'rail';

  return (
    <nav aria-label={t('a11y.primaryNavigation')} className="flex flex-col gap-6 px-3 py-4">
      {NAV_GROUPS.map((group) => (
        <div key={group.id} className="flex flex-col gap-1">
          <h2
            className={clsx(
              'px-3 text-xs font-semibold tracking-wide text-white/60 uppercase',
              isRail && 'md:max-xl:sr-only',
            )}
          >
            {t(group.labelKey)}
          </h2>
          <ul className="flex flex-col">
            {group.items.map((item) => {
              const active = isActivePath(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    title={t(item.labelKey)}
                    className={clsx(
                      'flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 ease-out',
                      isRail && 'md:max-xl:justify-center md:max-xl:px-0',
                      active
                        ? 'bg-royal text-white'
                        : 'text-white/85 hover:bg-white/10 hover:text-white',
                    )}
                  >
                    <Icon size={20} aria-hidden="true" className="shrink-0" />
                    <span className={clsx(isRail && 'md:max-xl:sr-only')}>{t(item.labelKey)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
