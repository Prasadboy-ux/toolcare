'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Permission } from '@toolcare/domain';
import { t } from '@/i18n';
import { isActivePath } from '@/lib/nav-active';
import { filterNavGroups } from './nav-config';

interface SidebarNavProps {
  /** `rail`: desktop sidebar, collapses to icons on tablets. `sheet`: always full labels. */
  variant: 'rail' | 'sheet';
  permissions: readonly Permission[];
  onNavigate?: () => void;
}

export function SidebarNav({ variant, permissions, onNavigate }: SidebarNavProps) {
  const pathname = usePathname();
  const isRail = variant === 'rail';
  const groups = filterNavGroups(permissions);

  return (
    <nav aria-label={t('a11y.primaryNavigation')} className="flex flex-col gap-6 px-3 py-4">
      {groups.map((group) => (
        <div key={group.id} className="flex flex-col gap-1">
          <h2
            className={clsx(
              'px-3 pb-1 text-xs font-semibold tracking-wide text-white/60 uppercase',
              isRail && 'md:max-xl:sr-only',
            )}
          >
            {group.label}
          </h2>
          <ul className="flex flex-col gap-1">
            {group.items.map((item) => {
              const active = isActivePath(pathname, item.href, item.exactMatch);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    title={item.label}
                    className={clsx(
                      'relative flex min-h-11 items-center gap-3 overflow-hidden rounded-lg px-3 text-sm font-medium transition-colors duration-150 ease-out md:min-h-10',
                      isRail && 'md:max-xl:justify-center md:max-xl:px-0',
                      active
                        ? 'bg-royal text-white'
                        : 'text-white/85 hover:bg-white/10 hover:text-white',
                    )}
                  >
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="bg-cyan absolute inset-y-2 start-0 w-[3px] rounded-e-full"
                      />
                    ) : null}
                    <Icon size={18} aria-hidden="true" className="shrink-0" />
                    <span className={clsx('truncate', isRail && 'md:max-xl:sr-only')}>
                      {item.label}
                    </span>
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
