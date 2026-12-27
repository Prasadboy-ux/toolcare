import {
  Activity,
  Award,
  Bell,
  Building2,
  Calculator,
  CalendarClock,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderTree,
  Gauge,
  GitBranch,
  LayoutDashboard,
  Lock,
  MapPin,
  ScrollText,
  Server,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Thermometer,
  Truck,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { Permission } from '@toolcare/domain';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  requiredPermission?: Permission;
  exactMatch?: boolean;
}

export interface NavGroup {
  id: string;
  label: string;
  items: readonly NavItem[];
}

/**
 * ToolCare V2 Enterprise Navigation Architecture: covers all 16 core operational, metrological,
 * ISO/IEC 17025:2017 compliance, and enterprise administration sections.
 */
export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'operations',
    label: 'Overview & Assets',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/equipment', label: 'Equipment registry', icon: Gauge },
      {
        href: '/calibrations/workflow',
        label: 'Calibration management',
        icon: Workflow,
        requiredPermission: 'calibration:read',
      },
      {
        href: '/calibrations/due',
        label: 'Calibration schedule',
        icon: CalendarClock,
        requiredPermission: 'calibration:read',
      },
    ],
  },
  {
    id: 'metrology',
    label: 'Metrology & Resources',
    items: [
      {
        href: '/traceability',
        label: 'Traceability',
        icon: GitBranch,
        requiredPermission: 'traceability:read',
      },
      {
        href: '/uncertainty',
        label: 'Measurement uncertainty',
        icon: Calculator,
        requiredPermission: 'uncertainty:read',
      },
      {
        href: '/suppliers',
        label: 'Supplier management',
        icon: Truck,
        requiredPermission: 'supplier:read',
      },
      {
        href: '/competency',
        label: 'Personnel competency',
        icon: Award,
        requiredPermission: 'competency:read',
      },
      {
        href: '/environment',
        label: 'Environmental monitoring',
        icon: Thermometer,
        requiredPermission: 'environment:read',
      },
    ],
  },
  {
    id: 'quality',
    label: 'Quality & ISO 17025',
    items: [
      {
        href: '/nonconformities',
        label: 'Nonconformity & CAPA',
        icon: ShieldAlert,
        requiredPermission: 'nonconformity:read',
      },
      {
        href: '/investigations',
        label: 'OOT investigations',
        icon: ClipboardCheck,
        requiredPermission: 'investigation:read',
      },
      {
        href: '/documents/controlled',
        label: 'Document control',
        icon: FileCheck2,
        requiredPermission: 'document:read',
      },
      {
        href: '/documents',
        label: 'Certificates',
        icon: FileText,
        requiredPermission: 'certificate:read',
        exactMatch: true,
      },
      {
        href: '/compliance',
        label: 'ISO/IEC 17025 compliance',
        icon: ShieldCheck,
        requiredPermission: 'compliance:read',
      },
      {
        href: '/audits',
        label: 'Internal audits',
        icon: Activity,
        requiredPermission: 'governance:read',
      },
      {
        href: '/management-review',
        label: 'Management review',
        icon: Building2,
        requiredPermission: 'governance:read',
      },
      { href: '/reports', label: 'Reports', icon: FileSpreadsheet },
      { href: '/notifications', label: 'Notifications', icon: Bell },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      {
        href: '/admin',
        label: 'Admin overview',
        icon: Server,
        requiredPermission: 'security:read',
        exactMatch: true,
      },
      { href: '/admin/users', label: 'Users', icon: Users, requiredPermission: 'user:read' },
      {
        href: '/admin/roles',
        label: 'Roles & permissions',
        icon: Lock,
        requiredPermission: 'user:read',
      },
      {
        href: '/admin/security',
        label: 'Security monitoring',
        icon: ShieldAlert,
        requiredPermission: 'security:read',
      },
      {
        href: '/admin/sessions',
        label: 'Active sessions',
        icon: Activity,
        requiredPermission: 'security:manage_sessions',
      },
      {
        href: '/admin/audit-logs',
        label: 'Audit logs',
        icon: ScrollText,
        requiredPermission: 'audit:read',
      },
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
        href: '/admin/settings',
        label: 'Settings & backup',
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
