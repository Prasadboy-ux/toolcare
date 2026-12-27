'use client';

import { Bell, LogOut, Search, User } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { ROLE_LABELS, type RoleName } from '@toolcare/domain';
import { apiRequest } from '@/lib/api-client';

interface TopBarActionsProps {
  fullName: string;
  role: RoleName;
}

/** Global search, notifications link, and keyboard-navigable account menu. */
export function TopBarActions({ fullName, role }: TopBarActionsProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuListRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && menuOpen) {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  function handleMenuKeyDown(event: React.KeyboardEvent) {
    const items = menuListRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    if (!items || items.length === 0) return;
    const arr = Array.from(items);
    const activeIndex = arr.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      arr[(activeIndex + 1) % arr.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      arr[(activeIndex - 1 + arr.length) % arr.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      arr[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      arr[arr.length - 1]?.focus();
    }
  }

  function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    const q = search.trim();
    router.push(q ? `/equipment?search=${encodeURIComponent(q)}` : '/equipment');
  }

  async function handleLogout(all: boolean) {
    setBusy(true);
    await apiRequest(all ? '/api/v1/auth/logout-all' : '/api/v1/auth/logout', { method: 'POST' });
    setBusy(false);
    setMenuOpen(false);
    router.push('/login?notice=logged_out');
    router.refresh();
  }

  return (
    <div className="ms-auto flex items-center gap-2 md:gap-3">
      <form onSubmit={handleSearch} role="search" className="relative hidden md:block">
        <label htmlFor="global-equipment-search" className="sr-only">
          Search equipment by code or name
        </label>
        <Search
          size={16}
          aria-hidden="true"
          className="text-muted pointer-events-none absolute start-3 top-1/2 -translate-y-1/2"
        />
        <input
          id="global-equipment-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search equipment…"
          className="border-border bg-bg text-navy placeholder:text-muted/80 focus:border-royal min-h-10 w-56 rounded-lg border ps-10 pe-3 text-sm xl:w-64"
        />
      </form>

      <Link
        href="/notifications"
        aria-label="Notifications"
        className="text-navy hover:bg-bg inline-flex size-11 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 ease-out md:size-10"
      >
        <Bell size={18} aria-hidden="true" />
      </Link>

      <div ref={menuContainerRef} className="relative">
        <button
          ref={triggerRef}
          type="button"
          aria-label={`Account menu for ${fullName}`}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-controls={menuId}
          onClick={() => setMenuOpen((prev) => !prev)}
          className="border-border text-navy hover:bg-bg flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border bg-white px-3 text-sm font-medium transition-colors duration-150 ease-out sm:min-w-0 md:min-h-10"
        >
          <User size={16} aria-hidden="true" className="shrink-0" />
          <span className="hidden max-w-36 truncate sm:inline">{fullName}</span>
        </button>

        {menuOpen ? (
          <div
            ref={menuListRef}
            id={menuId}
            role="menu"
            onKeyDown={handleMenuKeyDown}
            className="border-border shadow-popover absolute end-0 top-full z-40 mt-2 w-60 rounded-(--radius-card) border bg-white p-2"
          >
            <div className="border-border mb-1 border-b px-3 py-2">
              <p className="text-navy truncate text-sm font-semibold">{fullName}</p>
              <p className="text-muted text-xs">{ROLE_LABELS[role]}</p>
            </div>
            <Link
              role="menuitem"
              href="/profile"
              onClick={() => setMenuOpen(false)}
              className="text-navy hover:bg-bg flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm"
            >
              <User size={16} aria-hidden="true" />
              <span>Profile &amp; security</span>
            </Link>
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => void handleLogout(false)}
              className="text-navy hover:bg-bg flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-start text-sm"
            >
              <LogOut size={16} aria-hidden="true" />
              <span>Sign out</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => void handleLogout(true)}
              className="text-status-overdue hover:bg-status-overdue-bg flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-start text-sm"
            >
              <LogOut size={16} aria-hidden="true" />
              <span>Sign out all devices</span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
