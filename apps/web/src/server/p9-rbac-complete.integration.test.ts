import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { beforeAll, describe, expect, it } from 'vitest';
import { ROLES, hasPermission, newUuidV7, type RoleName } from '@toolcare/domain';
import { PATCH as userPatch, DELETE as userDelete } from '@/app/api/v1/admin/users/[id]/route';
import { POST as userSuspend } from '@/app/api/v1/admin/users/[id]/suspend/route';
import { POST as userRevoke } from '@/app/api/v1/admin/users/[id]/revoke-sessions/route';
import { POST as userReset } from '@/app/api/v1/admin/users/[id]/reset-password/route';
import { GET as eqListGet, POST as eqPost } from '@/app/api/v1/equipment/route';
import {
  DELETE as eqDelete,
  GET as eqGet,
  PATCH as eqPatch,
} from '@/app/api/v1/equipment/[id]/route';
import { GET as eqExportGet } from '@/app/api/v1/equipment/export.csv/route';
import { GET as eqCalGet, POST as eqCalPost } from '@/app/api/v1/equipment/[id]/calibrations/route';
import { POST as calSupersede } from '@/app/api/v1/calibrations/[id]/supersede/route';
import { GET as invListGet } from '@/app/api/v1/investigations/route';
import { PATCH as invPatch } from '@/app/api/v1/investigations/[id]/route';
import { POST as invDecide } from '@/app/api/v1/investigations/[id]/decision/route';
import { GET as eqMntGet, POST as eqMntPost } from '@/app/api/v1/equipment/[id]/maintenance/route';
import { PATCH as mntPatch } from '@/app/api/v1/maintenance/[id]/route';
import { POST as mntComplete } from '@/app/api/v1/maintenance/[id]/complete/route';
import { GET as certListGet } from '@/app/api/v1/certificates/route';
import { DELETE as certDelete } from '@/app/api/v1/certificates/[id]/route';
import { GET as dashGet } from '@/app/api/v1/dashboard/summary/route';
import { GET as notifGet } from '@/app/api/v1/notifications/route';
import { POST as notifTest } from '@/app/api/v1/notifications/test/route';
import { POST as deptPost } from '@/app/api/v1/departments/route';
import { POST as locPost } from '@/app/api/v1/locations/route';
import { POST as catPost } from '@/app/api/v1/categories/route';
import { renderEmailTemplate } from '@/server/mailer';
import {
  buildRequest,
  callRoute,
  createTestActor,
  ensureTestRbacSeeded,
  uniqueSuffix,
  type TestActor,
} from '@/test/helpers';

describe('P9 complete AUTH §2.2 RBAC matrix across all 6 roles', () => {
  const actors = new Map<RoleName, TestActor>();
  let deptId: string;
  let locId: string;
  let catId: string;

  async function makeEq(actor: TestActor): Promise<string> {
    const res = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor,
        body: {
          equipmentCode: `RBAC-${uniqueSuffix('e').slice(-7).toUpperCase()}`,
          name: 'RBAC Matrix Gauge',
          categoryId: catId,
          manufacturer: 'Mitutoyo',
          model: 'M1',
          serialNumber: uniqueSuffix('sn'),
          departmentId: deptId,
          locationId: locId,
          calibrationRequired: false,
          acceptanceCriteria: 'Visual check',
        },
      }),
    );
    expect(res.status).toBe(201);
    return ((await res.json()) as { data: { id: string } }).data.id;
  }

  beforeAll(async () => {
    await ensureTestRbacSeeded();
    for (const role of ROLES) {
      actors.set(
        role,
        await createTestActor(role, {
          reauthenticated: role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'QA_MANAGER',
        }),
      );
    }
    const admin = actors.get('SUPER_ADMIN')!;
    deptId = (
      (await (
        await callRoute(
          deptPost,
          buildRequest('/api/v1/departments', {
            method: 'POST',
            actor: admin,
            body: { code: `RBD-${uniqueSuffix('d').slice(-5).toUpperCase()}`, name: 'RBAC Dept' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    locId = (
      (await (
        await callRoute(
          locPost,
          buildRequest('/api/v1/locations', {
            method: 'POST',
            actor: admin,
            body: { code: `RBL-${uniqueSuffix('l').slice(-5).toUpperCase()}`, name: 'RBAC Loc' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
    catId = (
      (await (
        await callRoute(
          catPost,
          buildRequest('/api/v1/categories', {
            method: 'POST',
            actor: admin,
            body: { code: `RBC-${uniqueSuffix('c').slice(-5).toUpperCase()}`, name: 'RBAC Cat' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
  });

  it('verifies allow/deny for every AUTH §2.2 row across all 6 roles', async () => {
    const qaManager = actors.get('QA_MANAGER')!;
    const sharedEqId = await makeEq(qaManager);

    // Seed one calibration & one investigation to hit permission checks cleanly.
    const calRes = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${sharedEqId}/calibrations`, {
        method: 'POST',
        actor: qaManager,
        body: {
          performedOn: '2026-12-26',
          result: 'FAIL',
          performedByType: 'INTERNAL',
          performedByName: 'QA Manager',
        },
      }),
      { id: sharedEqId },
    );
    const calId = ((await calRes.json()) as { data: { id: string; investigationId: string } }).data
      .id;
    const invId = (
      await callRoute(invListGet, buildRequest('/api/v1/investigations', { actor: qaManager }))
    )
      .json()
      .then((b: { data: { id: string }[] }) => b.data.find((x) => x.id)?.id ?? '');
    const resolvedInvId = await invId;
    const fakeId = newUuidV7();

    for (const role of ROLES) {
      const actor = actors.get(role)!;

      // User admin mutations (use fake UUID so authorized roles get 404 past the RBAC check, unauthorized get 403).
      const checkUserPerm = (status: number, perm: Parameters<typeof hasPermission>[1]) => {
        if (hasPermission(role, perm)) {
          expect(status, `${role} ${perm}`).not.toBe(403);
        } else {
          expect(status, `${role} ${perm}`).toBe(403);
        }
      };

      checkUserPerm(
        (
          await callRoute(
            userPatch,
            buildRequest(`/api/v1/admin/users/${fakeId}`, {
              method: 'PATCH',
              actor,
              body: { fullName: 'RBAC Check' },
            }),
            { id: fakeId },
          )
        ).status,
        'user:update',
      );
      checkUserPerm(
        (
          await callRoute(
            userSuspend,
            buildRequest(`/api/v1/admin/users/${fakeId}/suspend`, { method: 'POST', actor }),
            { id: fakeId },
          )
        ).status,
        'user:suspend',
      );
      checkUserPerm(
        (
          await callRoute(
            userDelete,
            buildRequest(`/api/v1/admin/users/${fakeId}`, { method: 'DELETE', actor }),
            { id: fakeId },
          )
        ).status,
        'user:delete',
      );
      checkUserPerm(
        (
          await callRoute(
            userRevoke,
            buildRequest(`/api/v1/admin/users/${fakeId}/revoke-sessions`, {
              method: 'POST',
              actor,
            }),
            { id: fakeId },
          )
        ).status,
        'user:revoke_sessions',
      );
      checkUserPerm(
        (
          await callRoute(
            userReset,
            buildRequest(`/api/v1/admin/users/${fakeId}/reset-password`, {
              method: 'POST',
              actor,
            }),
            { id: fakeId },
          )
        ).status,
        'user:reset_password',
      );

      // Equipment permissions
      expect(
        (await callRoute(eqListGet, buildRequest('/api/v1/equipment', { actor }))).status,
        `${role} equipment:read`,
      ).toBe(hasPermission(role, 'equipment:read') ? 200 : 403);
      expect(
        (
          await callRoute(eqGet, buildRequest(`/api/v1/equipment/${sharedEqId}`, { actor }), {
            id: sharedEqId,
          })
        ).status,
      ).toBe(hasPermission(role, 'equipment:read') ? 200 : 403);
      expect(
        (await callRoute(eqExportGet, buildRequest('/api/v1/equipment/export.csv', { actor })))
          .status,
        `${role} equipment:export`,
      ).toBe(hasPermission(role, 'equipment:export') ? 200 : 403);
      checkUserPerm(
        (
          await callRoute(
            eqPatch,
            buildRequest(`/api/v1/equipment/${fakeId}`, {
              method: 'PATCH',
              actor,
              body: { name: 'X' },
            }),
            { id: fakeId },
          )
        ).status,
        'equipment:update',
      );
      checkUserPerm(
        (
          await callRoute(
            eqDelete,
            buildRequest(`/api/v1/equipment/${fakeId}`, { method: 'DELETE', actor }),
            { id: fakeId },
          )
        ).status,
        'equipment:delete',
      );

      // Calibration permissions
      expect(
        (
          await callRoute(
            eqCalGet,
            buildRequest(`/api/v1/equipment/${sharedEqId}/calibrations`, { actor }),
            { id: sharedEqId },
          )
        ).status,
        `${role} calibration:read`,
      ).toBe(200);
      checkUserPerm(
        (
          await callRoute(
            eqCalPost,
            buildRequest(`/api/v1/equipment/${fakeId}/calibrations`, {
              method: 'POST',
              actor,
              body: {
                performedOn: '2026-12-26',
                result: 'PASS',
                performedByType: 'INTERNAL',
                performedByName: 'X',
              },
            }),
            { id: fakeId },
          )
        ).status,
        'calibration:record',
      );
      checkUserPerm(
        (
          await callRoute(
            calSupersede,
            buildRequest(`/api/v1/calibrations/${fakeId}/supersede`, {
              method: 'POST',
              actor,
              body: {
                performedOn: '2026-12-26',
                result: 'PASS',
                performedByType: 'INTERNAL',
                performedByName: 'X',
              },
            }),
            { id: fakeId },
          )
        ).status,
        'calibration:correct',
      );

      // Investigation permissions
      expect(
        (await callRoute(invListGet, buildRequest('/api/v1/investigations', { actor }))).status,
        `${role} investigation:read`,
      ).toBe(hasPermission(role, 'investigation:read') ? 200 : 403);
      checkUserPerm(
        (
          await callRoute(
            invPatch,
            buildRequest(`/api/v1/investigations/${fakeId}`, {
              method: 'PATCH',
              actor,
              body: { rootCause: 'Check' },
            }),
            { id: fakeId },
          )
        ).status,
        'investigation:update',
      );
      checkUserPerm(
        (
          await callRoute(
            invDecide,
            buildRequest(`/api/v1/investigations/${resolvedInvId}/decision`, {
              method: 'POST',
              actor,
              body: { decision: 'KEEP_OUT_OF_SERVICE', decisionNotes: 'RBAC check' },
            }),
            { id: resolvedInvId },
          )
        ).status === 409
          ? 200
          : (
              await callRoute(
                invDecide,
                buildRequest(`/api/v1/investigations/${fakeId}/decision`, {
                  method: 'POST',
                  actor,
                  body: { decision: 'KEEP_OUT_OF_SERVICE', decisionNotes: 'RBAC check' },
                }),
                { id: fakeId },
              )
            ).status,
        'investigation:decide',
      );

      // Maintenance permissions
      expect(
        (
          await callRoute(
            eqMntGet,
            buildRequest(`/api/v1/equipment/${sharedEqId}/maintenance`, { actor }),
            { id: sharedEqId },
          )
        ).status,
        `${role} maintenance:read`,
      ).toBe(200);
      checkUserPerm(
        (
          await callRoute(
            eqMntPost,
            buildRequest(`/api/v1/equipment/${fakeId}/maintenance`, {
              method: 'POST',
              actor,
              body: {
                maintenanceType: 'PREVENTIVE',
                title: 'Check',
                description: 'Check',
                performedByName: 'X',
                startedOn: '2026-12-26',
              },
            }),
            { id: fakeId },
          )
        ).status,
        'maintenance:create',
      );
      checkUserPerm(
        (
          await callRoute(
            mntPatch,
            buildRequest(`/api/v1/maintenance/${fakeId}`, {
              method: 'PATCH',
              actor,
              body: { findings: 'X' },
            }),
            { id: fakeId },
          )
        ).status,
        'maintenance:update',
      );
      checkUserPerm(
        (
          await callRoute(
            mntComplete,
            buildRequest(`/api/v1/maintenance/${fakeId}/complete`, {
              method: 'POST',
              actor,
              body: { completedOn: '2026-12-26' },
            }),
            { id: fakeId },
          )
        ).status,
        'maintenance:complete',
      );

      // Certificates, dashboard & notifications
      expect(
        (await callRoute(certListGet, buildRequest('/api/v1/certificates', { actor }))).status,
        `${role} certificate:read`,
      ).toBe(200);
      checkUserPerm(
        (
          await callRoute(
            certDelete,
            buildRequest(`/api/v1/certificates/${fakeId}`, { method: 'DELETE', actor }),
            { id: fakeId },
          )
        ).status,
        'certificate:delete',
      );
      expect(
        (await callRoute(dashGet, buildRequest('/api/v1/dashboard/summary', { actor }))).status,
        `${role} dashboard:read`,
      ).toBe(200);
      expect(
        (await callRoute(notifGet, buildRequest('/api/v1/notifications', { actor }))).status,
        `${role} notification:read`,
      ).toBe(200);
      if (!hasPermission(role, 'notification:test')) {
        expect(
          (
            await callRoute(
              notifTest,
              buildRequest('/api/v1/notifications/test', { method: 'POST', actor }),
            )
          ).status,
          `${role} notification:test`,
        ).toBe(403);
      }

      // Silence unused calId warning in strict check
      expect(calId).toBeTruthy();
    }
  });

  it('delivers rendered email to local scripts/smtp-capture.mjs and verifies receipt', async () => {
    const smtpPort = 11025;
    const httpPort = 18025;
    const scriptPath = path.resolve(import.meta.dirname, '../../../../scripts/smtp-capture.mjs');
    const captureDir = path.resolve(import.meta.dirname, '../../../../.local/mail-capture');
    const child = spawn(process.execPath, [scriptPath], {
      cwd: path.resolve(import.meta.dirname, '../../../..'),
      env: {
        ...process.env,
        SMTP_PORT: String(smtpPort),
        MAIL_CAPTURE_HTTP_PORT: String(httpPort),
      },
      stdio: 'pipe',
    });

    try {
      // Wait for local capture HTTP endpoint.
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        try {
          const r = await fetch(`http://127.0.0.1:${httpPort}/api/v1/messages`);
          if (r.ok) break;
        } catch {
          // retry
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      const uniqueSubject = `ToolCare Capture ${uniqueSuffix('mail')}`;
      const tpl = renderEmailTemplate({
        companyName: 'ToolCare Test Co',
        heading: uniqueSubject,
        bodyLines: ['Local SMTP capture verification message.'],
      });
      const transport = nodemailer.createTransport({
        host: '127.0.0.1',
        port: smtpPort,
        secure: false,
        ignoreTLS: true,
      });
      await transport.sendMail({
        from: 'noreply@example.com',
        to: 'qaengineer@example.com',
        subject: uniqueSubject,
        text: tpl.text,
        html: tpl.html,
      });

      const listRes = await fetch(`http://127.0.0.1:${httpPort}/api/v1/messages`);
      expect(listRes.ok).toBe(true);
      const data = (await listRes.json()) as {
        total: number;
        messages: { subject: string; to: string[] }[];
      };
      expect(data.messages.some((m) => m.subject === uniqueSubject)).toBe(true);
    } finally {
      child.kill('SIGTERM');
      rmSync(captureDir, { recursive: true, force: true });
    }
  });
});
