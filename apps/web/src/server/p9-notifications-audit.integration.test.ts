import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { ROLES, hasPermission, newUuidV7, type RoleName } from '@toolcare/domain';
import { GET as auditGet } from '@/app/api/v1/audit-logs/route';
import { GET as auditExportGet } from '@/app/api/v1/audit-logs/export.csv/route';
import { GET as notifGet } from '@/app/api/v1/notifications/route';
import { POST as notifReadPost } from '@/app/api/v1/notifications/[id]/read/route';
import { POST as notifTestPost } from '@/app/api/v1/notifications/test/route';
import { POST as eqPost } from '@/app/api/v1/equipment/route';
import { POST as eqCalPost } from '@/app/api/v1/equipment/[id]/calibrations/route';
import { POST as deptPost } from '@/app/api/v1/departments/route';
import { POST as locPost } from '@/app/api/v1/locations/route';
import { POST as catPost } from '@/app/api/v1/categories/route';
import { getDb } from '@/server/db';
import {
  processPendingEmailNotifications,
  queueNotificationIfAbsent,
  runDailyReminderJob,
} from '@/server/notifications-service';
import {
  buildRequest,
  callRoute,
  createTestActor,
  ensureTestRbacSeeded,
  uniqueSuffix,
  type TestActor,
} from '@/test/helpers';

function collectRouteFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...collectRouteFiles(full));
    } else if (entry === 'route.ts') {
      results.push(full);
    }
  }
  return results;
}

describe('P9 notifications, audit viewer & AC-AUD-01/02', () => {
  const actors = new Map<RoleName, TestActor>();

  beforeAll(async () => {
    await ensureTestRbacSeeded();
    for (const role of ROLES) {
      actors.set(
        role,
        await createTestActor(role, {
          reauthenticated: role === 'SUPER_ADMIN',
        }),
      );
    }
  });

  it('dedupes reminders, respects retry backoff -> FAILED, and isolates own notifications (IDOR)', async () => {
    const db = getDb();
    const superAdmin = actors.get('SUPER_ADMIN')!;
    const viewer = actors.get('VIEWER')!;
    const qaEngineer = actors.get('QA_ENGINEER')!;
    const now = new Date('2026-12-26T08:00:00.000Z');

    // Create equipment with owner = viewer, due in exactly 14 days (matches default [30,14,7]).
    const d = (
      (await (
        await callRoute(
          deptPost,
          buildRequest('/api/v1/departments', {
            method: 'POST',
            actor: superAdmin,
            body: {
              code: `ND9-${uniqueSuffix('d').slice(-5).toUpperCase()}`,
              name: 'Notif Dept',
              headUserId: viewer.id,
            },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    const l = (
      (await (
        await callRoute(
          locPost,
          buildRequest('/api/v1/locations', {
            method: 'POST',
            actor: superAdmin,
            body: { code: `NL9-${uniqueSuffix('l').slice(-5).toUpperCase()}`, name: 'Notif Loc' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    const c = (
      (await (
        await callRoute(
          catPost,
          buildRequest('/api/v1/categories', {
            method: 'POST',
            actor: superAdmin,
            body: { code: `NC9-${uniqueSuffix('c').slice(-5).toUpperCase()}`, name: 'Notif Cat' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;

    const eqId = (
      (await (
        await callRoute(
          eqPost,
          buildRequest('/api/v1/equipment', {
            method: 'POST',
            actor: qaEngineer,
            body: {
              equipmentCode: `NTF-${uniqueSuffix('e').slice(-5).toUpperCase()}`,
              name: 'Reminder Caliper',
              categoryId: c,
              manufacturer: 'Mitutoyo',
              model: 'M1',
              serialNumber: uniqueSuffix('sn'),
              departmentId: d,
              locationId: l,
              ownerUserId: viewer.id,
              calibrationRequired: true,
              calibrationIntervalDays: 14,
              acceptanceCriteria: '+/- 0.02 mm',
            },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;

    await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqId}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-12-26',
          nextDueDate: '2027-01-09',
          result: 'PASS',
          performedByType: 'INTERNAL',
          performedByName: 'QA Engineer',
        },
      }),
      { id: eqId },
    );

    const deliveredEmails: string[] = [];
    const run1 = await runDailyReminderJob(db, {
      now,
      sender: async ({ to }) => {
        deliveredEmails.push(to);
      },
    });
    expect(run1.locked).toBe(true);
    expect(run1.queued).toBeGreaterThanOrEqual(1);
    expect(deliveredEmails).toContain(viewer.email);

    // Second run same day does not duplicate reminder.
    const countBefore = await db.notification.count({
      where: { entityId: eqId, eventType: 'CALIBRATION_REMINDER' },
    });
    await runDailyReminderJob(db, {
      now,
      sender: async () => {},
    });
    const countAfter = await db.notification.count({
      where: { entityId: eqId, eventType: 'CALIBRATION_REMINDER' },
    });
    expect(countAfter).toBe(countBefore);

    // Verify 3 failed retries mark deliveryStatus = FAILED and appear to admins.
    const failKey = `FAIL-TEST-${newUuidV7()}`;
    await queueNotificationIfAbsent(db, {
      recipientUserId: viewer.id,
      eventType: 'CALIBRATION_REMINDER',
      entityType: 'equipment',
      entityId: eqId,
      title: 'Retry Test',
      body: 'Simulate SMTP failure',
      channel: 'EMAIL',
      dedupeKey: failKey,
      now,
    });
    const failSender = async () => {
      throw new Error('simulated SMTP outage');
    };
    await processPendingEmailNotifications(db, { now, sender: failSender });
    await processPendingEmailNotifications(db, {
      now: new Date(now.getTime() + 2 * 60_000),
      sender: failSender,
    });
    await processPendingEmailNotifications(db, {
      now: new Date(now.getTime() + 10 * 60_000),
      sender: failSender,
    });
    const failedRow = await db.notification.findUniqueOrThrow({ where: { dedupeKey: failKey } });
    expect(failedRow.deliveryStatus).toBe('FAILED');
    expect(failedRow.retryCount).toBe(3);

    // IDOR: qaEngineer cannot mark viewer's notification read (404).
    const idorRes = await callRoute(
      notifReadPost,
      buildRequest(`/api/v1/notifications/${failedRow.id}/read`, {
        method: 'POST',
        actor: qaEngineer,
      }),
      { id: failedRow.id },
    );
    expect(idorRes.status).toBe(404);

    // Admin sees failedDeliveries; viewer does not.
    const adminNotifs = (await (
      await callRoute(notifGet, buildRequest('/api/v1/notifications', { actor: superAdmin }))
    ).json()) as { failedDeliveries: unknown[] };
    expect(adminNotifs.failedDeliveries.length).toBeGreaterThanOrEqual(1);

    const viewerNotifs = (await (
      await callRoute(notifGet, buildRequest('/api/v1/notifications', { actor: viewer }))
    ).json()) as { failedDeliveries: unknown[] };
    expect(viewerNotifs.failedDeliveries).toEqual([]);

    // notification:test RBAC check.
    expect(
      (
        await callRoute(
          notifTestPost,
          buildRequest('/api/v1/notifications/test', { method: 'POST', actor: viewer }),
        )
      ).status,
    ).toBe(403);
  });

  it('enforces audit:read and audit:export RBAC, re-auth, and audits viewing audit logs', async () => {
    const db = getDb();
    for (const role of ROLES) {
      const actor = actors.get(role)!;
      const listRes = await callRoute(auditGet, buildRequest('/api/v1/audit-logs', { actor }));
      expect(listRes.status, `${role} audit:read`).toBe(
        hasPermission(role, 'audit:read') ? 200 : 403,
      );

      const exportRes = await callRoute(
        auditExportGet,
        buildRequest('/api/v1/audit-logs/export.csv', { actor }),
      );
      expect(exportRes.status, `${role} audit:export`).toBe(
        hasPermission(role, 'audit:export') ? 200 : 403,
      );
    }

    // Viewing audit logs emits AUDIT_LOG_VIEWED.
    const viewedCount = await db.auditLog.count({ where: { action: 'AUDIT_LOG_VIEWED' } });
    expect(viewedCount).toBeGreaterThanOrEqual(2);

    // SUPER_ADMIN without re-auth gets REAUTH_REQUIRED on export.
    const superNoReauth = await createTestActor('SUPER_ADMIN', { reauthenticated: false });
    const reauthCheck = await callRoute(
      auditExportGet,
      buildRequest('/api/v1/audit-logs/export.csv', { actor: superNoReauth }),
    );
    expect(reauthCheck.status).toBe(403);
    expect(((await reauthCheck.json()) as { error: { code: string } }).error.code).toBe(
      'REAUTH_REQUIRED',
    );
  });

  it('AC-AUD-01: every API route uses defineApiRoute (or explicit 405 guard)', () => {
    const apiRoot = path.resolve(import.meta.dirname, '../app/api/v1');
    const files = collectRouteFiles(apiRoot);
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content, `route missing defineApiRoute: ${file}`).toContain('defineApiRoute');
    }
  });

  it('AC-AUD-02: audit_logs rows contain zero passwords, hashes, tokens, or MFA secrets', async () => {
    const rows = await getDb().auditLog.findMany({ take: 5000 });
    expect(rows.length).toBeGreaterThan(10);
    const forbidden = [
      'passwordHash',
      'password_hash',
      'mfaSecretEncrypted',
      'mfa_secret_encrypted',
      '$argon2',
      'ToolCare-Test-Pass-2026!',
      'Brand-New-Password-2026!',
    ];
    for (const row of rows) {
      const text = JSON.stringify(row.summary ?? {});
      for (const token of forbidden) {
        expect(text, `secret ${token} leaked in audit log ${row.id.toString()}`).not.toContain(
          token,
        );
      }
    }
  });
});
