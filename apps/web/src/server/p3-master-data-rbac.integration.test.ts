import { beforeAll, describe, expect, it } from 'vitest';
import { ROLES, hasPermission, type RoleName } from '@toolcare/domain';
import { GET as deptGet, POST as deptPost } from '@/app/api/v1/departments/route';
import { DELETE as deptDelete, PATCH as deptPatch } from '@/app/api/v1/departments/[id]/route';
import { GET as locGet, POST as locPost } from '@/app/api/v1/locations/route';
import { DELETE as locDelete, PATCH as locPatch } from '@/app/api/v1/locations/[id]/route';
import { GET as catGet, POST as catPost } from '@/app/api/v1/categories/route';
import { DELETE as catDelete, PATCH as catPatch } from '@/app/api/v1/categories/[id]/route';
import { GET as usersGet, POST as usersPost } from '@/app/api/v1/admin/users/route';
import { GET as settingsGet, PATCH as settingsPatch } from '@/app/api/v1/admin/settings/route';
import {
  buildRequest,
  callRoute,
  createTestActor,
  ensureTestRbacSeeded,
  uniqueSuffix,
  type TestActor,
} from '@/test/helpers';

describe('P3 master data CRUD & RBAC matrix enforcement', () => {
  const actors = new Map<RoleName, TestActor>();

  beforeAll(async () => {
    await ensureTestRbacSeeded();
    for (const role of ROLES) {
      actors.set(
        role,
        await createTestActor(role, {
          reauthenticated: role === 'SUPER_ADMIN' || role === 'ADMIN',
        }),
      );
    }
  });

  it('supports department CRUD, headUserId, and blocks deleting a department with active users', async () => {
    const qaManager = actors.get('QA_MANAGER')!;
    const headUser = actors.get('QA_ENGINEER')!;
    const code = `DEPT-${uniqueSuffix('d').slice(-8).toUpperCase()}`;

    const createRes = await callRoute(
      deptPost,
      buildRequest('/api/v1/departments', {
        method: 'POST',
        actor: qaManager,
        body: { code, name: 'Test Metrology Dept', headUserId: headUser.id },
      }),
    );
    expect(createRes.status).toBe(201);
    const created = ((await createRes.json()) as { data: { id: string; headUserId: string } }).data;
    expect(created.headUserId).toBe(headUser.id);

    // Duplicate code rejected.
    const dupRes = await callRoute(
      deptPost,
      buildRequest('/api/v1/departments', {
        method: 'POST',
        actor: qaManager,
        body: { code, name: 'Duplicate' },
      }),
    );
    expect(dupRes.status).toBe(409);

    // Update name.
    const patchRes = await callRoute(
      deptPatch,
      buildRequest(`/api/v1/departments/${created.id}`, {
        method: 'PATCH',
        actor: qaManager,
        body: { name: 'Renamed Dept' },
      }),
      { id: created.id },
    );
    expect(patchRes.status).toBe(200);

    // Assigning an active user into this department blocks deletion (409).
    await createTestActor('VIEWER', { departmentId: created.id });
    const blockedDelete = await callRoute(
      deptDelete,
      buildRequest(`/api/v1/departments/${created.id}`, {
        method: 'DELETE',
        actor: qaManager,
      }),
      { id: created.id },
    );
    expect(blockedDelete.status).toBe(409);

    // Empty department soft-deletes cleanly.
    const emptyCode = `EMP-${uniqueSuffix('e').slice(-8).toUpperCase()}`;
    const emptyRes = await callRoute(
      deptPost,
      buildRequest('/api/v1/departments', {
        method: 'POST',
        actor: qaManager,
        body: { code: emptyCode, name: 'Empty Dept' },
      }),
    );
    const emptyId = ((await emptyRes.json()) as { data: { id: string } }).data.id;
    const delOk = await callRoute(
      deptDelete,
      buildRequest(`/api/v1/departments/${emptyId}`, { method: 'DELETE', actor: qaManager }),
      { id: emptyId },
    );
    expect(delOk.status).toBe(200);
  });

  it('supports location and category CRUD', async () => {
    const admin = actors.get('ADMIN')!;
    const locCode = `LOC-${uniqueSuffix('l').slice(-8).toUpperCase()}`;
    const lCreate = await callRoute(
      locPost,
      buildRequest('/api/v1/locations', {
        method: 'POST',
        actor: admin,
        body: { code: locCode, name: 'Clean Room', description: 'ISO controlled temp' },
      }),
    );
    expect(lCreate.status).toBe(201);
    const locId = ((await lCreate.json()) as { data: { id: string } }).data.id;
    expect(
      (
        await callRoute(
          locPatch,
          buildRequest(`/api/v1/locations/${locId}`, {
            method: 'PATCH',
            actor: admin,
            body: { name: 'Clean Room 2' },
          }),
          { id: locId },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await callRoute(
          locDelete,
          buildRequest(`/api/v1/locations/${locId}`, { method: 'DELETE', actor: admin }),
          { id: locId },
        )
      ).status,
    ).toBe(200);

    const catCode = `CAT-${uniqueSuffix('c').slice(-8).toUpperCase()}`;
    const cCreate = await callRoute(
      catPost,
      buildRequest('/api/v1/categories', {
        method: 'POST',
        actor: admin,
        body: { code: catCode, name: 'Gauge Blocks' },
      }),
    );
    expect(cCreate.status).toBe(201);
    const catId = ((await cCreate.json()) as { data: { id: string } }).data.id;
    expect(
      (
        await callRoute(
          catPatch,
          buildRequest(`/api/v1/categories/${catId}`, {
            method: 'PATCH',
            actor: admin,
            body: { name: 'Ceramic Gauge Blocks' },
          }),
          { id: catId },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await callRoute(
          catDelete,
          buildRequest(`/api/v1/categories/${catId}`, { method: 'DELETE', actor: admin }),
          { id: catId },
        )
      ).status,
    ).toBe(200);
  });

  it('enforces RBAC allow/deny across all 6 roles for P2 & P3 endpoints', async () => {
    for (const role of ROLES) {
      const actor = actors.get(role)!;

      // department:read / location:read / category:read -> all roles allowed
      expect(
        (await callRoute(deptGet, buildRequest('/api/v1/departments', { actor }))).status,
      ).toBe(hasPermission(role, 'department:read') ? 200 : 403);
      expect((await callRoute(locGet, buildRequest('/api/v1/locations', { actor }))).status).toBe(
        hasPermission(role, 'location:read') ? 200 : 403,
      );
      expect((await callRoute(catGet, buildRequest('/api/v1/categories', { actor }))).status).toBe(
        hasPermission(role, 'category:read') ? 200 : 403,
      );

      // department:manage / location:manage / category:manage -> SUPER_ADMIN, ADMIN, QA_MANAGER only
      const dPost = await callRoute(
        deptPost,
        buildRequest('/api/v1/departments', {
          method: 'POST',
          actor,
          body: { code: `R-${uniqueSuffix('d').slice(-8).toUpperCase()}`, name: 'Role Dept' },
        }),
      );
      expect(dPost.status, `${role} dept:manage`).toBe(
        hasPermission(role, 'department:manage') ? 201 : 403,
      );

      const lPost = await callRoute(
        locPost,
        buildRequest('/api/v1/locations', {
          method: 'POST',
          actor,
          body: { code: `R-${uniqueSuffix('l').slice(-8).toUpperCase()}`, name: 'Role Loc' },
        }),
      );
      expect(lPost.status, `${role} location:manage`).toBe(
        hasPermission(role, 'location:manage') ? 201 : 403,
      );

      const cPost = await callRoute(
        catPost,
        buildRequest('/api/v1/categories', {
          method: 'POST',
          actor,
          body: { code: `R-${uniqueSuffix('c').slice(-8).toUpperCase()}`, name: 'Role Cat' },
        }),
      );
      expect(cPost.status, `${role} category:manage`).toBe(
        hasPermission(role, 'category:manage') ? 201 : 403,
      );

      // user:read / user:create -> SUPER_ADMIN, ADMIN only
      expect(
        (await callRoute(usersGet, buildRequest('/api/v1/admin/users', { actor }))).status,
      ).toBe(hasPermission(role, 'user:read') ? 200 : 403);
      const uPost = await callRoute(
        usersPost,
        buildRequest('/api/v1/admin/users', {
          method: 'POST',
          actor,
          body: {
            username: uniqueSuffix('m'),
            email: `${uniqueSuffix('m')}@example.com`,
            fullName: 'Matrix User',
            role: 'VIEWER',
          },
        }),
      );
      expect(uPost.status, `${role} user:create`).toBe(
        hasPermission(role, 'user:create') ? 201 : 403,
      );

      // settings:read / settings:update -> SUPER_ADMIN, ADMIN only
      expect(
        (await callRoute(settingsGet, buildRequest('/api/v1/admin/settings', { actor }))).status,
      ).toBe(hasPermission(role, 'settings:read') ? 200 : 403);
      expect(
        (
          await callRoute(
            settingsPatch,
            buildRequest('/api/v1/admin/settings', {
              method: 'PATCH',
              actor,
              body: { calibrationDueWindowDays: 14 },
            }),
          )
        ).status,
      ).toBe(hasPermission(role, 'settings:update') ? 200 : 403);
    }
  });
});
