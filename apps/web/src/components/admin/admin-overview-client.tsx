'use client';

import {
  Activity,
  Database,
  HardDrive,
  Lock,
  Server,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { apiRequest } from '@/lib/api-client';
import type { AdminSecurityOverviewDto } from '@/server/admin-security-service';

interface SystemStatusSummary {
  database: {
    healthy: boolean;
    leastPrivilegeAppRoleEnforced: boolean;
    appendOnlyAuditTriggersActive: boolean;
  };
  storage: {
    writable: boolean;
    privateOutsideWebRoot: boolean;
    uploadMaxBytes: number;
  };
  securityConfig: {
    environment: string;
    httpsEnforced: boolean;
    trustProxy: boolean;
    sessionIdleMinutes: number;
    sessionAbsoluteHours: number;
    reauthWindowMinutes: number;
    schedulerEnabled: boolean;
    passwordHashing: string;
    mfaCipher: string;
  };
  backupAndMaintenance: {
    retentionYears: number;
    maintenanceMode: boolean;
    lastBackupCheckedAt: string | null;
    scriptAvailable: string;
    stats: {
      users: number;
      equipment: number;
      certificates: number;
      calibrations: number;
      auditLogs: number;
      failedNotifications: number;
      openNonconformities: number;
    };
  };
}

export function AdminOverviewClient({
  security,
  system: initialSystem,
}: {
  security: AdminSecurityOverviewDto;
  system: SystemStatusSummary;
}) {
  const [system, setSystem] = useState(initialSystem);
  const [busy, setBusy] = useState(false);
  const [sysMessage, setSysMessage] = useState<string | null>(null);
  const [pendingPatch, setPendingPatch] = useState<{
    maintenanceMode?: boolean;
    markBackupVerifiedNow?: boolean;
  } | null>(null);

  async function patchSystem(payload: {
    maintenanceMode?: boolean;
    markBackupVerifiedNow?: boolean;
  }) {
    setBusy(true);
    setSysMessage(null);
    const res = await apiRequest<{ data: SystemStatusSummary }>('/api/v1/admin/system-status', {
      method: 'PATCH',
      body: payload,
    });
    setBusy(false);
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setPendingPatch(payload);
        return;
      }
      setSysMessage(res.error.message);
      return;
    }
    setPendingPatch(null);
    setSystem(res.data.data);
    setSysMessage(
      payload.markBackupVerifiedNow
        ? 'Backup verification timestamp recorded.'
        : `Maintenance mode ${res.data.data.backupAndMaintenance.maintenanceMode ? 'enabled' : 'disabled'}.`,
    );
  }

  const m = security.metrics24h;
  const stats = system.backupAndMaintenance.stats;

  const cards = [
    {
      label: 'Active sessions',
      value: m.activeSessions,
      href: '/admin/sessions',
      icon: Activity,
      tone: 'text-royal-strong',
    },
    {
      label: 'Failed logins (24h)',
      value: m.failedLogins,
      href: '/admin/security?failedOnly=true',
      icon: ShieldAlert,
      tone: m.failedLogins > 0 ? 'text-status-due' : 'text-navy',
    },
    {
      label: 'Privileged roles w/o MFA',
      value: m.usersWithoutMfaInMandatoryRoles,
      href: '/admin/users',
      icon: Lock,
      tone: m.usersWithoutMfaInMandatoryRoles > 0 ? 'text-status-overdue' : 'text-status-ok',
    },
    {
      label: 'Open nonconformities',
      value: stats.openNonconformities,
      href: '/nonconformities',
      icon: ShieldCheck,
      tone: stats.openNonconformities > 0 ? 'text-status-due' : 'text-status-ok',
    },
  ];

  const shortcuts = [
    {
      href: '/admin/users',
      title: 'User directory',
      desc: `${stats.users.toLocaleString('en-US')} active accounts · create, suspend, enforce MFA, revoke sessions.`,
      icon: Users,
    },
    {
      href: '/admin/roles',
      title: 'Roles & permissions',
      desc: 'Inspect least-privilege RBAC grants across 6 enterprise and quality roles.',
      icon: Lock,
    },
    {
      href: '/admin/security',
      title: 'Security monitoring',
      desc: `${m.successfulLogins.toLocaleString('en-US')} successful / ${m.failedLogins.toLocaleString('en-US')} failed attempts (24h) + credential-stuffing monitor.`,
      icon: ShieldAlert,
    },
    {
      href: '/admin/sessions',
      title: 'Session management',
      desc: 'Review active session tokens, MFA pending states, and revoke compromised sessions.',
      icon: Activity,
    },
    {
      href: '/admin/settings',
      title: 'Settings & backup status',
      desc: 'Configure windows, maintenance banner, security posture, and verify backup health.',
      icon: SlidersHorizontal,
    },
    {
      href: '/admin/audit-logs',
      title: 'Immutable audit trail',
      desc: `${stats.auditLogs.toLocaleString('en-US')} tamper-resistant audit events recorded in PostgreSQL.`,
      icon: Server,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Link
              key={c.label}
              href={c.href}
              className="border-border shadow-card hover:border-royal/50 flex flex-col justify-between gap-2 rounded-(--radius-card) border bg-white p-5 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-muted text-xs font-medium">{c.label}</span>
                <Icon size={16} className="text-muted" aria-hidden="true" />
              </div>
              <span className={`text-2xl font-semibold tabular-nums ${c.tone}`}>
                {c.value.toLocaleString('en-US')}
              </span>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-5">
          <div className="flex items-center gap-2">
            <Database size={18} className="text-royal-strong" aria-hidden="true" />
            <h2 className="text-navy text-base font-semibold">Platform &amp; security posture</h2>
          </div>
          <dl className="grid grid-cols-[190px_1fr] gap-y-2 text-xs">
            <dt className="text-muted">Database health</dt>
            <dd className="text-navy font-medium">
              {system.database.healthy ? 'Connected & operational' : 'Unreachable'}
            </dd>
            <dt className="text-muted">Private certificate storage</dt>
            <dd className="text-navy font-medium">
              {system.storage.writable ? 'Writable outside web root' : 'Storage write error'}
            </dd>
            <dt className="text-muted">Password hashing</dt>
            <dd className="text-navy font-medium">{system.securityConfig.passwordHashing}</dd>
            <dt className="text-muted">Session timeouts</dt>
            <dd className="text-navy font-medium tabular-nums">
              {system.securityConfig.sessionIdleMinutes}m idle /{' '}
              {system.securityConfig.sessionAbsoluteHours}h max
            </dd>
            <dt className="text-muted">HTTPS enforcement</dt>
            <dd className="text-navy font-medium">
              {system.securityConfig.httpsEnforced ? 'HTTPS active (HSTS)' : 'Local HTTP origin'}
            </dd>
            <dt className="text-muted">Trust proxy / hops</dt>
            <dd className="text-navy font-medium">
              {system.securityConfig.trustProxy ? 'Enabled' : 'Disabled (direct socket IP)'}
            </dd>
            <dt className="text-muted">Backup script &amp; check</dt>
            <dd className="text-navy font-mono">
              {system.backupAndMaintenance.scriptAvailable} (
              {system.backupAndMaintenance.lastBackupCheckedAt
                ? system.backupAndMaintenance.lastBackupCheckedAt.slice(0, 10)
                : 'Not verified'}
              )
            </dd>
            <dt className="text-muted">Maintenance mode</dt>
            <dd className="text-navy font-medium">
              {system.backupAndMaintenance.maintenanceMode ? 'Active' : 'Normal operation'}
            </dd>
          </dl>
          {sysMessage ? (
            <p role="status" className="text-royal-strong text-xs font-medium">
              {sysMessage}
            </p>
          ) : null}
          <div className="mt-1 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void patchSystem({ markBackupVerifiedNow: true })}
              className={buttonClasses('secondary')}
            >
              Mark backup verified
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void patchSystem({ maintenanceMode: !system.backupAndMaintenance.maintenanceMode })
              }
              className={buttonClasses('secondary')}
            >
              {system.backupAndMaintenance.maintenanceMode
                ? 'Disable maintenance mode'
                : 'Enable maintenance mode'}
            </button>
          </div>
        </section>

        <section className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-5">
          <div className="flex items-center gap-2">
            <HardDrive size={18} className="text-royal-strong" aria-hidden="true" />
            <h2 className="text-navy text-base font-semibold">Live inventory metrics</h2>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
            <div className="bg-bg rounded-lg p-3">
              <dt className="text-muted">Equipment</dt>
              <dd className="text-navy mt-1 text-lg font-semibold tabular-nums">
                {stats.equipment.toLocaleString('en-US')}
              </dd>
            </div>
            <div className="bg-bg rounded-lg p-3">
              <dt className="text-muted">Calibrations</dt>
              <dd className="text-navy mt-1 text-lg font-semibold tabular-nums">
                {stats.calibrations.toLocaleString('en-US')}
              </dd>
            </div>
            <div className="bg-bg rounded-lg p-3">
              <dt className="text-muted">Certificates</dt>
              <dd className="text-navy mt-1 text-lg font-semibold tabular-nums">
                {stats.certificates.toLocaleString('en-US')}
              </dd>
            </div>
            <div className="bg-bg rounded-lg p-3">
              <dt className="text-muted">Failed alerts</dt>
              <dd className="text-navy mt-1 text-lg font-semibold tabular-nums">
                {stats.failedNotifications.toLocaleString('en-US')}
              </dd>
            </div>
            <div className="bg-bg rounded-lg p-3">
              <dt className="text-muted">Admin actions (24h)</dt>
              <dd className="text-navy mt-1 text-lg font-semibold tabular-nums">
                {m.adminActions.toLocaleString('en-US')}
              </dd>
            </div>
            <div className="bg-bg rounded-lg p-3">
              <dt className="text-muted">Stuffing alerts (24h)</dt>
              <dd className="text-navy mt-1 text-lg font-semibold tabular-nums">
                {m.credentialStuffingAlerts.toLocaleString('en-US')}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <section
        aria-label="Administration modules"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {shortcuts.map((s) => {
          const Icon = s.icon;
          return (
            <Link
              key={s.href}
              href={s.href}
              className="border-border shadow-card hover:border-royal/50 flex items-start gap-3 rounded-(--radius-card) border bg-white p-5 transition-colors"
            >
              <Icon size={20} className="text-royal-strong mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h3 className="text-navy text-sm font-semibold">{s.title}</h3>
                <p className="text-muted mt-1 text-xs leading-relaxed">{s.desc}</p>
              </div>
            </Link>
          );
        })}
      </section>

      <ReauthDialog
        open={pendingPatch !== null}
        actionLabel="update system maintenance or backup verification state"
        onVerified={async () => {
          if (pendingPatch) await patchSystem(pendingPatch);
        }}
        onCancel={() => setPendingPatch(null)}
      />
    </div>
  );
}
