import {
  Bell,
  ClipboardCheck,
  FileText,
  FolderTree,
  Gauge,
  LayoutDashboard,
  MapPin,
  ShieldAlert,
  SlidersHorizontal,
  ScrollText,
  Users,
  Building2,
  FileSpreadsheet,
  type LucideIcon,
} from 'lucide-react';
import type { Permission } from '@toolcare/domain';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  requiredPermission?: Permission;
}

export interface NavGroup {
  id: string;
  label: string;
  items: readonly NavItem[];
}

/**
 * Full V1 sidebar structure (DESIGN_SPECIFICATION.md §1 + PAGE_INVENTORY.md V1 items only).
 * Items are filtered by the signed-in user's permissions on the server/shell; server API routes
 * independently enforce every permission check.
 */
export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'overview',
    label: 'Overview',
    items: [{ href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    id: 'equipment',
    label: 'Equipment',
    items: [{ href: '/equipment', label: 'Equipment register', icon: Gauge }],
  },
  {
    id: 'calibration',
    label: 'Calibration',
    items: [{ href: '/calibrations/due', label: 'Calibration schedule', icon: ClipboardCheck }],
  },
  {
    id: 'investigations',
    label: 'Investigations',
    items: [
      {
        href: '/investigations',
        label: 'Investigations',
        icon: ShieldAlert,
        requiredPermission: 'investigation:read',
      },
    ],
  },
  {
    id: 'documents',
    label: 'Documents',
    items: [{ href: '/documents', label: 'Certificates', icon: FileText }],
  },
  {
    id: 'reports',
    label: 'Reports',
    items: [
      { href: '/reports', label: 'Reports & exports', icon: FileSpreadsheet },
      { href: '/notifications', label: 'Notifications', icon: Bell },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { href: '/admin/users', label: 'Users', icon: Users, requiredPermission: 'user:read' },
      {
        href: '/admin/departments',
        label: 'Departments',
        icon: Building2,
        requiredPermission: 'department:manage',
      },
      {
        href: '/admin/locations',
        label: 'Locations',
        icon: MapPin,
        requiredPermission: 'location:manage',
      },
      {
        href: '/admin/categories',
        label: 'Categories',
        icon: FolderTree,
        requiredPermission: 'category:manage',
      },
      {
        href: '/admin/audit-logs',
        label: 'Audit logs',
        icon: ScrollText,
        requiredPermission: 'audit:read',
      },
      {
        href: '/admin/settings',
        label: 'Settings',
        icon: SlidersHorizontal,
        requiredPermission: 'settings:read',
      },
    ],
  },
];

export function filterNavGroups(permissions: readonly Permission[]): NavGroup[] {
  const permSet = new Set(permissions);
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => !item.requiredPermission || permSet.has(item.requiredPermission),
    ),
  })).filter((group) => group.items.length > 0);
}
