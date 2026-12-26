import { LayoutDashboard, type LucideIcon } from 'lucide-react';
import type { MessageKey } from '@/i18n';

export interface NavItem {
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
}

export interface NavGroup {
  id: string;
  labelKey: MessageKey;
  items: readonly NavItem[];
}

/**
 * Sidebar structure (DESIGN_SPECIFICATION section 1). A link is listed only once its page exists,
 * so the shell never points at a missing route. Groups still to come, with the phase that adds them:
 * Equipment (P4), Calibration (P5), Maintenance (P6), Investigations (P5), Documents (P7),
 * Reports (P8) and Administration (P2, shown to admin roles only).
 */
export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'overview',
    labelKey: 'nav.group.overview',
    items: [{ href: '/dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard }],
  },
];
