import * as OTPAuth from 'otpauth';
import { beforeAll, describe, expect, it } from 'vitest';
import { newUuidV7 } from '@toolcare/domain';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { POST as logoutPost } from '@/app/api/v1/auth/logout/route';
import { POST as logoutAllPost } from '@/app/api/v1/auth/logout-all/route';
import { GET as meGet } from '@/app/api/v1/auth/me/route';
import { POST as reauthPost } from '@/app/api/v1/auth/reauthenticate/route';
import { POST as resetRequestPost } from '@/app/api/v1/auth/password-reset/request/route';
import { POST as resetConfirmPost } from '@/app/api/v1/auth/password-reset/confirm/route';
import { POST as activatePost } from '@/app/api/v1/auth/activate/route';
import { POST as mfaEnrollStartPost } from '@/app/api/v1/auth/mfa/enroll/start/route';
import { POST as mfaEnrollConfirmPost } from '@/app/api/v1/auth/mfa/enroll/confirm/route';
import { POST as mfaVerifyPost } from '@/app/api/v1/auth/mfa/verify/route';
import { GET as usersGet, POST as usersPost } from '@/app/api/v1/admin/users/route';
import {
  DELETE as userDelete,
  GET as userGet,
  PATCH as userPatch,
} from '@/app/api/v1/admin/users/[id]/route';
import { POST as userSuspendPost } from '@/app/api/v1/admin/users/[id]/suspend/route';
import { POST as userUnlockPost } from '@/app/api/v1/admin/users/[id]/unlock/route';
import { POST as userRevokePost } from '@/app/api/v1/admin/users/[id]/revoke-sessions/route';
import { POST as userResetPost } from '@/app/api/v1/admin/users/[id]/reset-password/route';
import { PATCH as settingsPatch } from '@/app/api/v1/admin/settings/route';
import {
  activateAccount,
  confirmPasswordReset,
  loginWithCredentials,
  requestPasswordReset,
} from '@/server/auth-service';
import { randomOpaqueToken } from '@/server/crypto';
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from '@/server/csrf';
import { getDb } from '@/server/db';
import { resolveSessionByToken, sessionCookieName } from '@/server/session';
import { createUserAccount } from '@/server/users-service';
import {
  TEST_PASSWORD,
  assertNoSecretFields,
  buildRequest,
  callRoute,
  createTestActor,
  createTestUser,
  ensureTestRbacSeeded,
  extractCookieValue,
  hashToken,
  uniqueSuffix,
} from '@/test/helpers';

function currentTotp(secretBase32: string, email: string): string {
  return new OTPAuth.TOTP({
    issuer: 'ToolCare',
    label: email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  }).generate();
}

describe('P2 authentication & admin acceptance criteria', () => {
  beforeAll(async () => {
    await ensureTestRbacSeeded();
  });

  it('AC-AUTH-01: valid login creates a hashed DB session cookie and returns /dashboard', async () => {
    const user = await createTestUser('VIEWER');
    const res = await callRoute(
      loginPost,
      buildRequest('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.1.1' },
        body: { identifier: user.email, password: user.password },
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { state: string; redirectTo: string };
    expect(body).toEqual({ state: 'ACTIVE', redirectTo: '/dashboard' });

    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/');

    const rawToken = extractCookieValue(setCookie, sessionCookieName());
    expect(rawToken).toBeTruthy();

    const db = getDb();
    const storedByHash = await db.session.findUnique({
      where: { tokenHash: hashToken(rawToken!) },
    });
    expect(storedByHash).not.toBeNull();
    expect(storedByHash?.tokenHash).not.toBe(rawToken);
    expect(storedByHash?.reauthenticatedAt).toBeNull();
  });

  it('AC-AUTH-02: unknown user and wrong password return identical INVALID_CREDENTIALS errors', async () => {
    const user = await createTestUser('TECHNICIAN');
    const unknownRes = await callRoute(
      loginPost,
      buildRequest('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.2.1' },
        body: {
          identifier: `missing-${uniqueSuffix('u')}@example.com`,
          password: 'Wrong-Password-123!',
        },
      }),
    );
    const badPassRes = await callRoute(
      loginPost,
      buildRequest('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.2.2' },
        body: { identifier: user.email, password: 'Wrong-Password-123!' },
      }),
    );

    expect(unknownRes.status).toBe(401);
    expect(badPassRes.status).toBe(401);
    const unknownBody = (await unknownRes.json()) as { error: { code: string; message: string } };
    const badPassBody = (await badPassRes.json()) as { error: { code: string; message: string } };
    expect(unknownBody.error.code).toBe('INVALID_CREDENTIALS');
    expect(badPassBody.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknownBody.error.message).toBe(badPassBody.error.message);
  });

  it('AC-AUTH-03: five consecutive failures lock the account for 15 minutes and admin can unlock', async () => {
    const user = await createTestUser('QA_ENGINEER');
    const base = new Date('2026-12-26T10:00:00.000Z');
    const db = getDb();

    for (let i = 0; i < 5; i++) {
      const outcome = await loginWithCredentials(
        {
          identifier: user.email,
          password: 'Wrong-Password-999!',
          ipAddress: `10.0.3.${i + 1}`,
          userAgent: 'test',
          requestId: newUuidV7(),
        },
        { db, now: new Date(base.getTime() + i * 1000) },
      );
      expect(outcome.ok).toBe(false);
    }

    const lockedRow = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(lockedRow.failedLoginCount).toBe(5);
    expect(lockedRow.lockedUntil?.getTime()).toBe(base.getTime() + 4000 + 15 * 60_000);

    // Even valid password fails while locked.
    const duringLock = await loginWithCredentials(
      {
        identifier: user.email,
        password: user.password,
        ipAddress: '10.0.3.99',
        userAgent: 'test',
        requestId: newUuidV7(),
      },
      { db, now: new Date(base.getTime() + 60_000) },
    );
    expect(duringLock.ok).toBe(false);

    // Admin unlock with re-auth clears the lock.
    const admin = await createTestActor('ADMIN', { reauthenticated: true });
    const unlockRes = await callRoute(
      userUnlockPost,
      buildRequest(`/api/v1/admin/users/${user.id}/unlock`, { method: 'POST', actor: admin }),
      { id: user.id },
    );
    expect(unlockRes.status).toBe(200);
    const unlockedRow = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(unlockedRow.lockedUntil).toBeNull();
    expect(unlockedRow.failedLoginCount).toBe(0);
  });

  it('AC-AUTH-05: session expires after 30 min idle and 12 h absolute timeout', async () => {
    const db = getDb();
    const user = await createTestUser('VIEWER');
    const createdAt = new Date('2026-12-26T00:00:00.000Z');
    const login = await loginWithCredentials(
      {
        identifier: user.email,
        password: user.password,
        ipAddress: '10.0.5.1',
        userAgent: 'test',
        requestId: newUuidV7(),
      },
      { db, now: createdAt },
    );
    expect(login.ok).toBe(true);
    if (!login.ok) return;

    // 29 min idle -> valid
    expect(
      await resolveSessionByToken(login.rawToken, {
        db,
        now: new Date(createdAt.getTime() + 29 * 60_000),
      }),
    ).not.toBeNull();

    // 31 min after lastSeen -> expired by idle timeout
    expect(
      await resolveSessionByToken(login.rawToken, {
        db,
        now: new Date(createdAt.getTime() + 60 * 60_000),
      }),
    ).toBeNull();

    // Absolute 12h timeout even when kept active.
    const login2 = await loginWithCredentials(
      {
        identifier: user.email,
        password: user.password,
        ipAddress: '10.0.5.2',
        userAgent: 'test',
        requestId: newUuidV7(),
      },
      { db, now: createdAt },
    );
    expect(login2.ok).toBe(true);
    if (!login2.ok) return;

    await db.session.update({
      where: { id: login2.sessionId },
      data: { lastSeenAt: new Date(createdAt.getTime() + 11.9 * 3600_000) },
    });
    expect(
      await resolveSessionByToken(login2.rawToken, {
        db,
        now: new Date(createdAt.getTime() + 12 * 3600_000 + 1000),
      }),
    ).toBeNull();
  });

  it('AC-AUTH-06: logout-all invalidates every session and next request returns UNAUTHENTICATED', async () => {
    const actor = await createTestActor('VIEWER');
    const secondLogin = await loginWithCredentials({
      identifier: actor.email,
      password: TEST_PASSWORD,
      ipAddress: '10.0.6.1',
      userAgent: 'second-device',
      requestId: newUuidV7(),
    });
    expect(secondLogin.ok).toBe(true);
    if (!secondLogin.ok) return;

    const logoutAllRes = await callRoute(
      logoutAllPost,
      buildRequest('/api/v1/auth/logout-all', { method: 'POST', actor }),
    );
    expect(logoutAllRes.status).toBe(200);

    const meRes1 = await callRoute(meGet, buildRequest('/api/v1/auth/me', { actor }));
    expect(meRes1.status).toBe(401);
    const body1 = (await meRes1.json()) as { error: { code: string } };
    expect(body1.error.code).toBe('UNAUTHENTICATED');

    expect(await resolveSessionByToken(secondLogin.rawToken)).toBeNull();
  });

  it('AC-AUTH-07/08/09: password reset returns identical 202, enforces single-use & revokes sessions', async () => {
    const actor = await createTestActor('TECHNICIAN');
    const existingRes = await callRoute(
      resetRequestPost,
      buildRequest('/api/v1/auth/password-reset/request', {
        method: 'POST',
        body: { email: actor.email },
      }),
    );
    const missingRes = await callRoute(
      resetRequestPost,
      buildRequest('/api/v1/auth/password-reset/request', {
        method: 'POST',
        body: { email: `nobody-${uniqueSuffix('x')}@example.com` },
      }),
    );
    expect(existingRes.status).toBe(202);
    expect(missingRes.status).toBe(202);
    expect(await existingRes.json()).toEqual(await missingRes.json());

    // Obtain reset token via service in test mode (AC-AUTH-08, AC-AUTH-09).
    const issued = await requestPasswordReset({
      email: actor.email,
      ipAddress: '10.0.7.1',
      requestId: newUuidV7(),
    });
    expect(issued.rawTokenForTests).toBeTruthy();

    // Reuse of current password rejected.
    await expect(
      confirmPasswordReset({
        token: issued.rawTokenForTests!,
        newPassword: TEST_PASSWORD,
        ipAddress: '10.0.7.1',
        requestId: newUuidV7(),
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });

    const confirmRes = await callRoute(
      resetConfirmPost,
      buildRequest('/api/v1/auth/password-reset/confirm', {
        method: 'POST',
        body: { token: issued.rawTokenForTests!, password: 'Brand-New-Password-2026!' },
      }),
    );
    expect(confirmRes.status).toBe(200);

    // Second use of same token rejected (AC-AUTH-08).
    const secondUse = await callRoute(
      resetConfirmPost,
      buildRequest('/api/v1/auth/password-reset/confirm', {
        method: 'POST',
        body: { token: issued.rawTokenForTests!, password: 'Another-Password-2026!' },
      }),
    );
    expect(secondUse.status).toBe(401);

    // Existing session revoked (AC-AUTH-09).
    const meAfter = await callRoute(meGet, buildRequest('/api/v1/auth/me', { actor }));
    expect(meAfter.status).toBe(401);
  });

  it('AC-AUTH-11: ADMIN without MFA gets MFA_ENROLL_REQUIRED until enrolled; TOTP & single-use recovery code work', async () => {
    const adminUser = await createTestUser('ADMIN', { mfaEnabled: false });

    // Login produces restricted MFA_ENROLL_REQUIRED session.
    const loginRes = await callRoute(
      loginPost,
      buildRequest('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.11.1' },
        body: { identifier: adminUser.email, password: adminUser.password },
      }),
    );
    expect(loginRes.status).toBe(200);
    const loginBody = (await loginRes.json()) as { state: string; redirectTo: string };
    expect(loginBody).toEqual({ state: 'MFA_ENROLL_REQUIRED', redirectTo: '/mfa' });

    const csrfToken = randomOpaqueToken(24);
    const enrollToken = extractCookieValue(
      loginRes.headers.get('set-cookie'),
      sessionCookieName(),
    )!;
    const enrollCookie = `${sessionCookieName()}=${encodeURIComponent(enrollToken)}; ${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}`;

    // Restricted session CANNOT access admin APIs.
    const blocked = await callRoute(
      usersGet,
      buildRequest('/api/v1/admin/users', { cookie: enrollCookie }),
    );
    expect(blocked.status).toBe(403);

    // Enroll start & confirm rotate session to ACTIVE and return 10 recovery codes.
    const startRes = await callRoute(
      mfaEnrollStartPost,
      buildRequest('/api/v1/auth/mfa/enroll/start', {
        method: 'POST',
        cookie: enrollCookie,
        headers: { [CSRF_HEADER_NAME]: csrfToken },
      }),
    );
    expect(startRes.status).toBe(200);
    const startBody = (await startRes.json()) as { manualKey: string };
    const code = currentTotp(startBody.manualKey, adminUser.email);

    const confirmRes = await callRoute(
      mfaEnrollConfirmPost,
      buildRequest('/api/v1/auth/mfa/enroll/confirm', {
        method: 'POST',
        cookie: enrollCookie,
        headers: { [CSRF_HEADER_NAME]: csrfToken },
        body: { code },
      }),
    );
    expect(confirmRes.status).toBe(200);
    const confirmBody = (await confirmRes.json()) as { state: string; recoveryCodes: string[] };
    expect(confirmBody.state).toBe('ACTIVE');
    expect(confirmBody.recoveryCodes).toHaveLength(10);
    for (const rc of confirmBody.recoveryCodes) {
      expect(rc).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    }

    // Subsequent login lands in MFA_PENDING.
    const login2 = await callRoute(
      loginPost,
      buildRequest('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.11.2' },
        body: { identifier: adminUser.email, password: adminUser.password },
      }),
    );
    const login2Body = (await login2.json()) as { state: string };
    expect(login2Body.state).toBe('MFA_PENDING');

    const pendingToken = extractCookieValue(login2.headers.get('set-cookie'), sessionCookieName())!;
    const pendingCookie = `${sessionCookieName()}=${encodeURIComponent(pendingToken)}; ${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}`;

    // Verify using recovery code works once.
    const recovery = confirmBody.recoveryCodes[0]!;
    const verifyRes = await callRoute(
      mfaVerifyPost,
      buildRequest('/api/v1/auth/mfa/verify', {
        method: 'POST',
        cookie: pendingCookie,
        headers: { [CSRF_HEADER_NAME]: csrfToken },
        body: { code: recovery },
      }),
    );
    expect(verifyRes.status).toBe(200);
    const activeToken = extractCookieValue(
      verifyRes.headers.get('set-cookie'),
      sessionCookieName(),
    )!;
    expect(activeToken).not.toBe(pendingToken);

    // Reusing the same recovery code fails.
    const login3 = await callRoute(
      loginPost,
      buildRequest('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.11.3' },
        body: { identifier: adminUser.email, password: adminUser.password },
      }),
    );
    const pending3 = extractCookieValue(login3.headers.get('set-cookie'), sessionCookieName())!;
    const reuseRes = await callRoute(
      mfaVerifyPost,
      buildRequest('/api/v1/auth/mfa/verify', {
        method: 'POST',
        cookie: `${sessionCookieName()}=${encodeURIComponent(pending3)}; ${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}`,
        headers: { [CSRF_HEADER_NAME]: csrfToken },
        body: { code: recovery },
      }),
    );
    expect(reuseRes.status).toBe(401);

    // Logout works cleanly.
    const logoutRes = await callRoute(
      logoutPost,
      buildRequest('/api/v1/auth/logout', {
        method: 'POST',
        cookie: `${sessionCookieName()}=${encodeURIComponent(activeToken)}; ${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}`,
        headers: { [CSRF_HEADER_NAME]: csrfToken },
      }),
    );
    expect(logoutRes.status).toBe(200);
  });

  it('AC-ADM-01/02/06: only ADMIN/SUPER_ADMIN create users, ADMIN cannot touch SUPER_ADMIN, no secrets leaked', async () => {
    const qaManager = await createTestActor('QA_MANAGER');
    const admin = await createTestActor('ADMIN');
    const superAdmin = await createTestActor('SUPER_ADMIN', { reauthenticated: true });

    const denied = await callRoute(
      usersPost,
      buildRequest('/api/v1/admin/users', {
        method: 'POST',
        actor: qaManager,
        body: {
          username: uniqueSuffix('nope'),
          email: `${uniqueSuffix('nope')}@example.com`,
          fullName: 'Denied User',
          role: 'VIEWER',
        },
      }),
    );
    expect(denied.status).toBe(403);

    // ADMIN cannot create SUPER_ADMIN (AC-ADM-02).
    const escalateCreate = await callRoute(
      usersPost,
      buildRequest('/api/v1/admin/users', {
        method: 'POST',
        actor: admin,
        body: {
          username: uniqueSuffix('esc'),
          email: `${uniqueSuffix('esc')}@example.com`,
          fullName: 'Escalated',
          role: 'SUPER_ADMIN',
        },
      }),
    );
    expect(escalateCreate.status).toBe(403);

    // ADMIN cannot modify SUPER_ADMIN account.
    const escalatePatch = await callRoute(
      userPatch,
      buildRequest(`/api/v1/admin/users/${superAdmin.id}`, {
        method: 'PATCH',
        actor: admin,
        body: { fullName: 'Hacked Name' },
      }),
      { id: superAdmin.id },
    );
    expect(escalatePatch.status).toBe(403);

    // ADMIN can create VIEWER and activation works once.
    const created = await createUserAccount(
      {
        id: admin.id,
        role: 'ADMIN',
        ipAddress: '127.0.0.1',
        requestId: newUuidV7(),
      },
      {
        username: uniqueSuffix('act'),
        email: `${uniqueSuffix('act')}@example.com`,
        fullName: 'Activated Demo User',
        role: 'VIEWER',
      },
    );
    expect(created.activationTokenForTests).toBeTruthy();

    const actRes = await callRoute(
      activatePost,
      buildRequest('/api/v1/auth/activate', {
        method: 'POST',
        body: { token: created.activationTokenForTests!, password: 'Activated-Password-2026!' },
      }),
    );
    expect(actRes.status).toBe(200);
    await expect(
      activateAccount({
        token: created.activationTokenForTests!,
        password: 'Another-Password-2026!',
        ipAddress: '127.0.0.1',
        requestId: newUuidV7(),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });

    // AC-ADM-06: JSON scan proves zero secret fields in list, detail, and /me responses.
    const listRes = await callRoute(
      usersGet,
      buildRequest('/api/v1/admin/users', { actor: superAdmin }),
    );
    assertNoSecretFields(await listRes.json());
    const detailRes = await callRoute(
      userGet,
      buildRequest(`/api/v1/admin/users/${created.user.id}`, { actor: superAdmin }),
      { id: created.user.id },
    );
    assertNoSecretFields(await detailRes.json());
    const meRes = await callRoute(meGet, buildRequest('/api/v1/auth/me', { actor: superAdmin }));
    assertNoSecretFields(await meRes.json());
  });

  it('AC-ADM-03/04/05/07: step-up re-auth, soft delete preserves audit, admin revocation terminates session', async () => {
    const superNoReauth = await createTestActor('SUPER_ADMIN', { reauthenticated: false });
    const target = await createTestActor('VIEWER');

    // AC-ADM-05: sensitive actions require explicit re-auth.
    const roleNoReauth = await callRoute(
      userPatch,
      buildRequest(`/api/v1/admin/users/${target.id}`, {
        method: 'PATCH',
        actor: superNoReauth,
        body: { role: 'TECHNICIAN' },
      }),
      { id: target.id },
    );
    expect(roleNoReauth.status).toBe(403);
    expect(((await roleNoReauth.json()) as { error: { code: string } }).error.code).toBe(
      'REAUTH_REQUIRED',
    );

    const suspendNoReauth = await callRoute(
      userSuspendPost,
      buildRequest(`/api/v1/admin/users/${target.id}/suspend`, {
        method: 'POST',
        actor: superNoReauth,
      }),
      { id: target.id },
    );
    expect(suspendNoReauth.status).toBe(403);
    expect(((await suspendNoReauth.json()) as { error: { code: string } }).error.code).toBe(
      'REAUTH_REQUIRED',
    );

    const deleteNoReauth = await callRoute(
      userDelete,
      buildRequest(`/api/v1/admin/users/${target.id}`, {
        method: 'DELETE',
        actor: superNoReauth,
      }),
      { id: target.id },
    );
    expect(deleteNoReauth.status).toBe(403);
    expect(((await deleteNoReauth.json()) as { error: { code: string } }).error.code).toBe(
      'REAUTH_REQUIRED',
    );

    const revokeNoReauth = await callRoute(
      userRevokePost,
      buildRequest(`/api/v1/admin/users/${target.id}/revoke-sessions`, {
        method: 'POST',
        actor: superNoReauth,
      }),
      { id: target.id },
    );
    expect(revokeNoReauth.status).toBe(403);
    expect(((await revokeNoReauth.json()) as { error: { code: string } }).error.code).toBe(
      'REAUTH_REQUIRED',
    );

    const resetNoReauth = await callRoute(
      userResetPost,
      buildRequest(`/api/v1/admin/users/${target.id}/reset-password`, {
        method: 'POST',
        actor: superNoReauth,
      }),
      { id: target.id },
    );
    expect(resetNoReauth.status).toBe(403);
    expect(((await resetNoReauth.json()) as { error: { code: string } }).error.code).toBe(
      'REAUTH_REQUIRED',
    );

    const settingsNoReauth = await callRoute(
      settingsPatch,
      buildRequest('/api/v1/admin/settings', {
        method: 'PATCH',
        actor: superNoReauth,
        body: { calibrationDueWindowDays: 21 },
      }),
    );
    expect(settingsNoReauth.status).toBe(403);
    expect(((await settingsNoReauth.json()) as { error: { code: string } }).error.code).toBe(
      'REAUTH_REQUIRED',
    );

    // Step-up re-authentication succeeds.
    const reauthRes = await callRoute(
      reauthPost,
      buildRequest('/api/v1/auth/reauthenticate', {
        method: 'POST',
        actor: superNoReauth,
        body: { password: TEST_PASSWORD },
      }),
    );
    expect(reauthRes.status).toBe(200);

    // CSRF mismatch rejected.
    const badCsrf = await callRoute(
      userRevokePost,
      buildRequest(`/api/v1/admin/users/${target.id}/revoke-sessions`, {
        method: 'POST',
        actor: superNoReauth,
        includeCsrf: false,
      }),
      { id: target.id },
    );
    expect(badCsrf.status).toBe(403);

    // AC-ADM-07: admin session revocation terminates target session immediately.
    const revokeRes = await callRoute(
      userRevokePost,
      buildRequest(`/api/v1/admin/users/${target.id}/revoke-sessions`, {
        method: 'POST',
        actor: superNoReauth,
      }),
      { id: target.id },
    );
    expect(revokeRes.status).toBe(200);
    expect(
      (await callRoute(meGet, buildRequest('/api/v1/auth/me', { actor: target }))).status,
    ).toBe(401);

    // Role change now works with fresh re-auth.
    const roleOk = await callRoute(
      userPatch,
      buildRequest(`/api/v1/admin/users/${target.id}`, {
        method: 'PATCH',
        actor: superNoReauth,
        body: { role: 'TECHNICIAN' },
      }),
      { id: target.id },
    );
    expect(roleOk.status).toBe(200);

    // AC-ADM-04: soft delete preserves audit logs referencing the deleted user.
    const deleteRes = await callRoute(
      userDelete,
      buildRequest(`/api/v1/admin/users/${target.id}`, {
        method: 'DELETE',
        actor: superNoReauth,
      }),
      { id: target.id },
    );
    expect(deleteRes.status).toBe(200);
    const deletedRow = await getDb().user.findUniqueOrThrow({ where: { id: target.id } });
    expect(deletedRow.status).toBe('DEACTIVATED');
    expect(deletedRow.deletedAt).not.toBeNull();
    const auditCount = await getDb().auditLog.count({ where: { entityId: target.id } });
    expect(auditCount).toBeGreaterThanOrEqual(2);

    // Cannot suspend or delete self (AC-ADM-03 / AUTH §2.4).
    const selfDelete = await callRoute(
      userDelete,
      buildRequest(`/api/v1/admin/users/${superNoReauth.id}`, {
        method: 'DELETE',
        actor: superNoReauth,
      }),
      { id: superNoReauth.id },
    );
    expect(selfDelete.status).toBe(403);
  });
});
