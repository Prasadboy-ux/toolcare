import { createHash } from 'node:crypto';
import * as OTPAuth from 'otpauth';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { newUuidV7 } from '@toolcare/domain';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { POST as changePwdPost } from '@/app/api/v1/auth/change-password/route';
import { POST as mfaEnrollStartPost } from '@/app/api/v1/auth/mfa/enroll/start/route';
import { POST as mfaEnrollConfirmPost } from '@/app/api/v1/auth/mfa/enroll/confirm/route';
import { POST as mfaVerifyPost } from '@/app/api/v1/auth/mfa/verify/route';
import { GET as secEventsGet } from '@/app/api/v1/admin/security-events/route';
import { GET as sessionsGet } from '@/app/api/v1/admin/sessions/route';
import { POST as sessionRevokePost } from '@/app/api/v1/admin/sessions/[id]/revoke/route';
import { GET as rolesGet } from '@/app/api/v1/admin/roles/route';
import {
  GET as sysStatusGet,
  PATCH as sysStatusPatch,
} from '@/app/api/v1/admin/system-status/route';
import { GET as userActivityGet } from '@/app/api/v1/admin/users/[id]/activity/route';
import { POST as enforceMfaPost } from '@/app/api/v1/admin/users/[id]/enforce-mfa/route';
import { POST as certPost } from '@/app/api/v1/certificates/route';
import { GET as eqListGet, POST as eqPost } from '@/app/api/v1/equipment/route';
import { GET as eqIlacGet, POST as eqIlacPost } from '@/app/api/v1/equipment/[id]/ilac-g24/route';
import { GET as eqLabelGet } from '@/app/api/v1/equipment/[id]/label/route';
import { POST as eqRetirePost } from '@/app/api/v1/equipment/[id]/retire/route';
import { POST as eqCalPost } from '@/app/api/v1/equipment/[id]/calibrations/route';
import {
  GET as calObsGet,
  POST as calObsPost,
} from '@/app/api/v1/calibrations/[id]/observations/route';
import { POST as deptPost } from '@/app/api/v1/departments/route';
import { POST as locPost } from '@/app/api/v1/locations/route';
import { POST as catPost } from '@/app/api/v1/categories/route';
import { GET as compListGet, PATCH as compPatch } from '@/app/api/v1/compliance/requirements/route';
import { POST as compEvPost } from '@/app/api/v1/compliance/evidences/route';
import { POST as compVerifyPost } from '@/app/api/v1/compliance/requirements/[id]/verify/route';
import { POST as calReqPost } from '@/app/api/v1/calibrations/requests/route';
import { POST as calReqAdvPost } from '@/app/api/v1/calibrations/requests/[id]/advance/route';
import { POST as supPost } from '@/app/api/v1/suppliers/route';
import { POST as supQualPost } from '@/app/api/v1/suppliers/[id]/qualify/route';
import { POST as refStdPost } from '@/app/api/v1/traceability/reference-standards/route';
import { POST as traceLinkPost } from '@/app/api/v1/traceability/links/route';
import { POST as ubPost } from '@/app/api/v1/uncertainty/budgets/route';
import { POST as ubApprovePost } from '@/app/api/v1/uncertainty/budgets/[id]/approve/route';
import { GET as ubExportGet } from '@/app/api/v1/uncertainty/budgets/[id]/export/route';
import { POST as ubRevisePost } from '@/app/api/v1/uncertainty/budgets/[id]/revise/route';
import { PATCH as ncPatch, POST as ncPost } from '@/app/api/v1/nonconformities/route';
import { POST as ncReleasePost } from '@/app/api/v1/nonconformities/[id]/release/route';
import { POST as capaPost, PATCH as capaPatch } from '@/app/api/v1/capas/route';
import { POST as docPost } from '@/app/api/v1/documents/controlled/route';
import {
  POST as docRevPost,
  PATCH as docRevPatch,
} from '@/app/api/v1/documents/controlled/[id]/revisions/route';
import { GET as docDownloadGet } from '@/app/api/v1/documents/controlled/revisions/[revId]/download/route';
import { clientIpFromHeaders } from '@/server/audit';
import { randomOpaqueToken } from '@/server/crypto';
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from '@/server/csrf';
import { getDb } from '@/server/db';
import { resetEnvCacheForTests } from '@/server/env';
import { createSession, sessionCookieName } from '@/server/session';
import {
  assertNoSecretFields,
  buildRequest,
  callRoute,
  createTestActor,
  createTestUser,
  ensureTestRbacSeeded,
  extractCookieValue,
  getMigratorDb,
  hashToken,
  TEST_PASSWORD,
  uniqueSuffix,
  type TestActor,
} from '@/test/helpers';

const ORIGINAL_TRUST_PROXY = process.env.TRUST_PROXY;
const ORIGINAL_TRUSTED_HOPS = process.env.TRUSTED_PROXY_HOPS;

describe('ToolCare V2 enterprise security, RBAC & ISO/IEC 17025 integration suite', () => {
  let superAdmin: TestActor;
  let adminReauth: TestActor;
  let adminNoReauth: TestActor;
  let qaManagerReauth: TestActor;
  let qaEngineer: TestActor;
  let viewer: TestActor;
  let departmentId: string;
  let locationId: string;
  let categoryId: string;

  beforeAll(async () => {
    await ensureTestRbacSeeded();
    superAdmin = await createTestActor('SUPER_ADMIN', { reauthenticated: true });
    adminReauth = await createTestActor('ADMIN', { reauthenticated: true });
    adminNoReauth = await createTestActor('ADMIN', { reauthenticated: false });
    qaManagerReauth = await createTestActor('QA_MANAGER', { reauthenticated: true });
    qaEngineer = await createTestActor('QA_ENGINEER');
    viewer = await createTestActor('VIEWER');

    const d = await callRoute(
      deptPost,
      buildRequest('/api/v1/departments', {
        method: 'POST',
        actor: qaManagerReauth,
        body: { code: `V2D-${uniqueSuffix('d').slice(-5).toUpperCase()}`, name: 'V2 Dept' },
      }),
    );
    departmentId = ((await d.json()) as { data: { id: string } }).data.id;

    const l = await callRoute(
      locPost,
      buildRequest('/api/v1/locations', {
        method: 'POST',
        actor: qaManagerReauth,
        body: { code: `V2L-${uniqueSuffix('l').slice(-5).toUpperCase()}`, name: 'V2 Loc' },
      }),
    );
    locationId = ((await l.json()) as { data: { id: string } }).data.id;

    const c = await callRoute(
      catPost,
      buildRequest('/api/v1/categories', {
        method: 'POST',
        actor: qaManagerReauth,
        body: { code: `V2C-${uniqueSuffix('c').slice(-5).toUpperCase()}`, name: 'V2 Cat' },
      }),
    );
    categoryId = ((await c.json()) as { data: { id: string } }).data.id;
  });

  afterEach(() => {
    if (ORIGINAL_TRUST_PROXY === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = ORIGINAL_TRUST_PROXY;
    if (ORIGINAL_TRUSTED_HOPS === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = ORIGINAL_TRUSTED_HOPS;
    resetEnvCacheForTests();
  });

  async function makeEquipment(suffix: string): Promise<string> {
    const res = await callRoute(
      eqPost,
      buildRequest('/api/v1/equipment', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentCode: `V2EQ-${suffix}-${uniqueSuffix('eq').slice(-5).toUpperCase()}`,
          name: `Precision Gauge ${suffix}`,
          categoryId,
          manufacturer: 'Mitutoyo',
          model: '543-781B',
          serialNumber: uniqueSuffix('sn'),
          departmentId,
          locationId,
          measurementRange: '0-12.7 mm',
          resolution: '0.001 mm',
          accuracySpec: '±0.003 mm',
          calibrationRequired: true,
          calibrationIntervalDays: 365,
          calibrationWorkflowMode: 'OUTSOURCED',
          acceptanceCriteria: '±0.003 mm over full stroke',
        },
      }),
    );
    expect(res.status).toBe(201);
    return ((await res.json()) as { data: { id: string } }).data.id;
  }

  it('SEC-01: enforces public CSRF on login and gates XFF proxy trust safely', async () => {
    const user = await createTestUser('TECHNICIAN');
    const noCsrf = await callRoute(
      loginPost,
      buildRequest('/api/v1/auth/login', {
        method: 'POST',
        includeCsrf: false,
        body: { identifier: user.username, password: user.password },
      }),
    );
    expect(noCsrf.status).toBe(403);

    process.env.TRUST_PROXY = 'false';
    resetEnvCacheForTests();
    const h = new Headers({ 'x-forwarded-for': '198.51.100.77, 10.0.0.2' });
    expect(clientIpFromHeaders(h)).toBeNull();

    process.env.TRUST_PROXY = 'true';
    process.env.TRUSTED_PROXY_HOPS = '1';
    resetEnvCacheForTests();
    expect(clientIpFromHeaders(h)).toBe('10.0.0.2');
  });

  it('SEC-02: blocks credential stuffing IP without causing denial-of-service lockouts on target accounts', async () => {
    const victim = await createTestUser('TECHNICIAN');
    const stuffingIp = `203.0.113.${Math.floor(Math.random() * 200) + 20}`;
    process.env.TRUST_PROXY = 'true';
    process.env.TRUSTED_PROXY_HOPS = '1';
    resetEnvCacheForTests();

    for (let i = 0; i < 10; i++) {
      await callRoute(
        loginPost,
        buildRequest('/api/v1/auth/login', {
          method: 'POST',
          headers: { 'x-forwarded-for': stuffingIp },
          body: {
            identifier: `spray-user-${i}-${uniqueSuffix('cs')}@example.com`,
            password: 'WrongPassword123!',
          },
        }),
      );
    }

    const stuffed = await callRoute(
      loginPost,
      buildRequest('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': stuffingIp },
        body: { identifier: victim.username, password: victim.password },
      }),
    );
    expect(stuffed.status).toBe(429);

    // Victim account must NOT be locked out and must log in cleanly from another IP.
    const victimRow = await getDb().user.findUniqueOrThrow({ where: { id: victim.id } });
    expect(victimRow.lockedUntil).toBeNull();

    const legitLogin = await callRoute(
      loginPost,
      buildRequest('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '192.0.2.55' },
        body: { identifier: victim.username, password: victim.password },
      }),
    );
    expect(legitLogin.status).toBe(200);
  });

  it('SEC-03: isolates MFA pending secrets and revokes MFA_PENDING session on MFA brute force', async () => {
    const tech = await createTestActor('TECHNICIAN', { reauthenticated: true });
    const startRes = await callRoute(
      mfaEnrollStartPost,
      buildRequest('/api/v1/auth/mfa/enroll/start', { method: 'POST', actor: tech }),
    );
    expect(startRes.status).toBe(200);
    const { manualKey } = (await startRes.json()) as { manualKey: string };

    const rowBeforeConfirm = await getDb().user.findUniqueOrThrow({ where: { id: tech.id } });
    expect(rowBeforeConfirm.mfaEnabled).toBe(false);
    expect(rowBeforeConfirm.mfaSecretEncrypted).toBeNull();
    expect(rowBeforeConfirm.mfaPendingSecretEncrypted).not.toBeNull();

    const totp = new OTPAuth.TOTP({
      issuer: 'ToolCare',
      label: tech.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(manualKey),
    });
    const confirmRes = await callRoute(
      mfaEnrollConfirmPost,
      buildRequest('/api/v1/auth/mfa/enroll/confirm', {
        method: 'POST',
        actor: tech,
        body: { code: totp.generate() },
      }),
    );
    expect(confirmRes.status).toBe(200);

    const rowAfterConfirm = await getDb().user.findUniqueOrThrow({ where: { id: tech.id } });
    expect(rowAfterConfirm.mfaEnabled).toBe(true);
    expect(rowAfterConfirm.mfaPendingSecretEncrypted).toBeNull();

    // Create MFA_PENDING session and brute-force verify -> triggers 429 & revokes pending session.
    const pendingSession = await createSession(getDb(), {
      userId: tech.id,
      state: 'MFA_PENDING',
      ipAddress: '127.0.0.1',
      userAgent: 'mfa-bf-test',
    });
    const pendingActor: TestActor = {
      ...tech,
      sessionId: pendingSession.sessionId,
      rawSessionToken: pendingSession.rawToken,
      cookieHeader: `${sessionCookieName()}=${encodeURIComponent(pendingSession.rawToken)}; ${CSRF_COOKIE_NAME}=${encodeURIComponent(tech.csrfToken)}`,
    };

    let lastStatus = 0;
    for (let i = 0; i < 9; i++) {
      const r = await callRoute(
        mfaVerifyPost,
        buildRequest('/api/v1/auth/mfa/verify', {
          method: 'POST',
          actor: pendingActor,
          body: { code: '000000' },
        }),
      );
      lastStatus = r.status;
      if (lastStatus === 429) break;
    }
    expect(lastStatus).toBe(429);
    const revokedPending = await getDb().session.findUniqueOrThrow({
      where: { id: pendingSession.sessionId },
    });
    expect(revokedPending.revokedAt).not.toBeNull();
  });

  it('SEC-04: password change rotates current session and revokes sibling sessions', async () => {
    const u = await createTestUser('TECHNICIAN');
    const s1 = await createSession(getDb(), {
      userId: u.id,
      state: 'ACTIVE',
      ipAddress: '127.0.0.1',
      userAgent: 'session-1',
    });
    const s2 = await createSession(getDb(), {
      userId: u.id,
      state: 'ACTIVE',
      ipAddress: '127.0.0.1',
      userAgent: 'session-2',
    });
    const csrf = randomOpaqueToken(24);
    const res = await callRoute(
      changePwdPost,
      buildRequest('/api/v1/auth/change-password', {
        method: 'POST',
        cookie: `${sessionCookieName()}=${encodeURIComponent(s1.rawToken)}; ${CSRF_COOKIE_NAME}=${encodeURIComponent(csrf)}`,
        headers: { [CSRF_HEADER_NAME]: csrf },
        body: { currentPassword: TEST_PASSWORD, newPassword: 'Rotated-New-Pass-2026!' },
      }),
    );
    expect(res.status).toBe(200);
    const newCookie = extractCookieValue(res.headers.get('set-cookie'), sessionCookieName());
    expect(newCookie).toBeTruthy();
    expect(newCookie).not.toBe(s1.rawToken);

    const oldRows = await getDb().session.findMany({
      where: { id: { in: [s1.sessionId, s2.sessionId] } },
    });
    expect(oldRows.every((r) => r.revokedAt !== null)).toBe(true);
    const activeNew = await getDb().session.findUnique({
      where: { tokenHash: hashToken(newCookie!) },
    });
    expect(activeNew?.revokedAt).toBeNull();
  });

  it('ADM-01: enforces RBAC, anti-escalation, step-up reauth, and MFA policy propagation on admin APIs', async () => {
    // Non-admin denied across all new admin endpoints
    expect(
      (
        await callRoute(
          secEventsGet,
          buildRequest('/api/v1/admin/security-events', { actor: viewer }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          sessionsGet,
          buildRequest('/api/v1/admin/sessions', { actor: qaManagerReauth }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          sysStatusGet,
          buildRequest('/api/v1/admin/system-status', { actor: qaEngineer }),
        )
      ).status,
    ).toBe(403);
    expect(
      (await callRoute(rolesGet, buildRequest('/api/v1/admin/roles', { actor: viewer }))).status,
    ).toBe(403);

    // Admin allowed to inspect security monitoring & roles with zero leaked secrets
    const secRes = await callRoute(
      secEventsGet,
      buildRequest('/api/v1/admin/security-events', { actor: adminNoReauth }),
    );
    expect(secRes.status).toBe(200);
    assertNoSecretFields(await secRes.json());

    // ADMIN cannot enforce MFA or revoke session of SUPER_ADMIN (403 privilege escalation blocked)
    expect(
      (
        await callRoute(
          enforceMfaPost,
          buildRequest(`/api/v1/admin/users/${superAdmin.id}/enforce-mfa`, {
            method: 'POST',
            actor: adminReauth,
            body: { enforced: true },
          }),
          { id: superAdmin.id },
        )
      ).status,
    ).toBe(403);

    // Target ordinary user MFA enforcement requires reauth, then forces MFA_ENROLL_REQUIRED on login
    const targetUser = await createTestUser('QA_ENGINEER');
    expect(
      (
        await callRoute(
          enforceMfaPost,
          buildRequest(`/api/v1/admin/users/${targetUser.id}/enforce-mfa`, {
            method: 'POST',
            actor: adminNoReauth,
            body: { enforced: true },
          }),
          { id: targetUser.id },
        )
      ).status,
    ).toBe(403);

    const enforceOk = await callRoute(
      enforceMfaPost,
      buildRequest(`/api/v1/admin/users/${targetUser.id}/enforce-mfa`, {
        method: 'POST',
        actor: adminReauth,
        body: { enforced: true },
      }),
      { id: targetUser.id },
    );
    expect(enforceOk.status).toBe(200);

    const enforcedLogin = await callRoute(
      loginPost,
      buildRequest('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: targetUser.username, password: targetUser.password },
      }),
    );
    expect(enforcedLogin.status).toBe(200);
    expect(((await enforcedLogin.json()) as { state: string }).state).toBe('MFA_ENROLL_REQUIRED');

    // Revoking an active session requires reauth & SUPER_ADMIN system backup check requires SUPER_ADMIN + reauth
    const targetSession = await createSession(getDb(), {
      userId: targetUser.id,
      state: 'ACTIVE',
      ipAddress: '127.0.0.1',
      userAgent: 'revoke-target',
    });
    expect(
      (
        await callRoute(
          sessionRevokePost,
          buildRequest(`/api/v1/admin/sessions/${targetSession.sessionId}/revoke`, {
            method: 'POST',
            actor: adminNoReauth,
          }),
          { id: targetSession.sessionId },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          sessionRevokePost,
          buildRequest(`/api/v1/admin/sessions/${targetSession.sessionId}/revoke`, {
            method: 'POST',
            actor: adminReauth,
          }),
          { id: targetSession.sessionId },
        )
      ).status,
    ).toBe(200);
    expect(
      (await getDb().session.findUniqueOrThrow({ where: { id: targetSession.sessionId } }))
        .revokedAt,
    ).not.toBeNull();

    // Backup verification / system-status PATCH denied for ADMIN, allowed for SUPER_ADMIN
    expect(
      (
        await callRoute(
          sysStatusPatch,
          buildRequest('/api/v1/admin/system-status', {
            method: 'PATCH',
            actor: adminReauth,
            body: { markBackupVerifiedNow: true },
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          sysStatusPatch,
          buildRequest('/api/v1/admin/system-status', {
            method: 'PATCH',
            actor: superAdmin,
            body: { markBackupVerifiedNow: true },
          }),
        )
      ).status,
    ).toBe(200);
  });

  it('ISO-01: blocks unsubstantiated clause verification and rejects direct VERIFIED status edits', async () => {
    const clauseCode = `99.${uniqueSuffix('c').slice(-4)}`;
    const migrator = getMigratorDb();
    const reqId = newUuidV7();
    try {
      await migrator.isoComplianceRequirement.create({
        data: {
          id: reqId,
          clauseNumber: clauseCode,
          parentClause: '99',
          requirementTitle: 'Synthetic verification test clause',
          applicability: 'APPLICABLE',
          implementationStatus: 'NOT_IMPLEMENTED',
        },
      });
    } finally {
      await migrator.$disconnect();
    }

    const listRes = await callRoute(
      compListGet,
      buildRequest('/api/v1/compliance/requirements', { actor: qaManagerReauth }),
    );
    expect(listRes.status).toBe(200);

    // Direct PATCH attempting to bypass review and set VERIFIED -> 403
    expect(
      (
        await callRoute(
          compPatch,
          buildRequest('/api/v1/compliance/requirements', {
            method: 'PATCH',
            actor: qaEngineer,
            body: { id: reqId, implementationStatus: 'VERIFIED' },
          }),
        )
      ).status,
    ).toBe(403);

    // Verify with NO procedure and NO evidence -> 409 conflict
    expect(
      (
        await callRoute(
          compVerifyPost,
          buildRequest(`/api/v1/compliance/requirements/${reqId}/verify`, {
            method: 'POST',
            actor: qaManagerReauth,
            body: { approved: true },
          }),
          { id: reqId },
        )
      ).status,
    ).toBe(409);

    // Attach evidence -> verify now succeeds (200)
    const evRes = await callRoute(
      compEvPost,
      buildRequest('/api/v1/compliance/evidences', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          requirementId: reqId,
          title: 'Validated SOP linkage',
          evidenceType: 'PROCEDURE_REVISION',
          referencePath: 'SOP-TEST-99',
        },
      }),
    );
    expect(evRes.status).toBe(201);

    const verifyOk = await callRoute(
      compVerifyPost,
      buildRequest(`/api/v1/compliance/requirements/${reqId}/verify`, {
        method: 'POST',
        actor: qaManagerReauth,
        body: { approved: true },
      }),
      { id: reqId },
    );
    expect(verifyOk.status).toBe(200);
    const updatedReq = await getDb().isoComplianceRequirement.findUniqueOrThrow({
      where: { id: reqId },
    });
    expect(updatedReq.implementationStatus).toBe('VERIFIED');
    expect(updatedReq.verificationStatus).toBe('VERIFIED');
  });

  it('ISO-02: enforces 12-stage calibration transitions, traceability missing/invalid detection, and supplier reauth', async () => {
    const eqId = await makeEquipment('ISO2');

    // Internal calibration workflow allows skipping CERTIFICATE_RECEIVED directly to TECHNICAL_REVIEWED
    const reqRes = await callRoute(
      calReqPost,
      buildRequest('/api/v1/calibrations/requests', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentId: eqId,
          workflowMode: 'INTERNAL_CALIBRATION',
          acceptanceRequirements: 'Internal dimensional gauge block verification',
        },
      }),
    );
    expect(reqRes.status).toBe(201);
    const calReqId = ((await reqRes.json()) as { data: { id: string } }).data.id;

    for (const stage of [
      'REQUEST_REVIEWED',
      'EQUIPMENT_PREPARED',
      'DISPATCHED_OR_IN_LAB',
      'CALIBRATION_PERFORMED',
    ]) {
      const adv = await callRoute(
        calReqAdvPost,
        buildRequest(`/api/v1/calibrations/requests/${calReqId}/advance`, {
          method: 'POST',
          actor: qaEngineer,
          body: { targetStage: stage },
        }),
        { id: calReqId },
      );
      expect(adv.status).toBe(200);
    }

    // F-016: requester may not self-review; independent reviewer with step-up reauth is required.
    const selfReview = await callRoute(
      calReqAdvPost,
      buildRequest(`/api/v1/calibrations/requests/${calReqId}/advance`, {
        method: 'POST',
        actor: qaEngineer,
        body: { targetStage: 'TECHNICAL_REVIEWED' },
      }),
      { id: calReqId },
    );
    expect(selfReview.status).toBe(403);

    const independentReview = await callRoute(
      calReqAdvPost,
      buildRequest(`/api/v1/calibrations/requests/${calReqId}/advance`, {
        method: 'POST',
        actor: qaManagerReauth,
        body: { targetStage: 'TECHNICAL_REVIEWED' },
      }),
      { id: calReqId },
    );
    expect(independentReview.status).toBe(200);

    // Supplier creation + reauth qualification + expired reference standard traceability diagnostics
    const supRes = await callRoute(
      supPost,
      buildRequest('/api/v1/suppliers', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          code: `SUP-${uniqueSuffix('s').slice(-6).toUpperCase()}`,
          name: 'National Calibration Partner',
          accreditedUntil: '2020-01-01', // Expired accreditation
        },
      }),
    );
    expect(supRes.status).toBe(201);
    const supId = ((await supRes.json()) as { data: { id: string } }).data.id;
    expect(
      (
        await callRoute(
          supQualPost,
          buildRequest(`/api/v1/suppliers/${supId}/qualify`, {
            method: 'POST',
            actor: qaManagerReauth,
            body: { qualificationStatus: 'QUALIFIED' },
          }),
          { id: supId },
        )
      ).status,
    ).toBe(200);

    const stdRes = await callRoute(
      refStdPost,
      buildRequest('/api/v1/traceability/reference-standards', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          standardCode: `RS-${uniqueSuffix('r').slice(-6).toUpperCase()}`,
          name: 'Master Gauge Block',
          manufacturer: 'Mitutoyo',
          serialNumber: uniqueSuffix('rsn'),
          parameter: 'Length',
          measurementRange: '0-100 mm',
          expiresOn: '2021-01-01',
        },
      }),
    );
    const stdId = ((await stdRes.json()) as { data: { id: string } }).data.id;

    const calRes = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqId}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-12-26',
          result: 'PASS',
          performedByType: 'EXTERNAL',
          performedByName: 'National Calibration Partner',
        },
      }),
      { id: eqId },
    );
    expect(calRes.status).toBe(201);
    const calId = ((await calRes.json()) as { data: { id: string } }).data.id;

    const linkRes = await callRoute(
      traceLinkPost,
      buildRequest('/api/v1/traceability/links', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentId: eqId,
          calibrationRecordId: calId,
          providerId: supId,
          referenceStandardId: stdId,
        },
      }),
    );
    expect(linkRes.status).toBe(201);
    const linkPayload = (await linkRes.json()) as {
      data: { verificationStatus: string; warnings: { code: string }[] };
    };
    expect(['INVALID', 'MISSING']).toContain(linkPayload.data.verificationStatus);
    expect(linkPayload.data.warnings.length).toBeGreaterThan(0);

    // Retiring equipment requires reauth and puts it OUT_OF_SERVICE
    const retireRes = await callRoute(
      eqRetirePost,
      buildRequest(`/api/v1/equipment/${eqId}/retire`, {
        method: 'POST',
        actor: qaManagerReauth,
        body: { reason: 'End of metrological service life test retirement' },
      }),
      { id: eqId },
    );
    expect(retireRes.status).toBe(200);
    const retiredEq = await getDb().equipment.findUniqueOrThrow({ where: { id: eqId } });
    expect(retiredEq.retiredAt).not.toBeNull();
    expect(retiredEq.currentStatus).toBe('OUT_OF_SERVICE');
  });

  it('ISO-03: computes GUM uncertainty budgets, locks approved budgets via DB trigger, and creates draft revisions', async () => {
    const budgetCode = `UB-${uniqueSuffix('u').slice(-6).toUpperCase()}`;
    const createRes = await callRoute(
      ubPost,
      buildRequest('/api/v1/uncertainty/budgets', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          budgetCode,
          title: 'Mass Reference Calibration',
          measurand: 'Mass error',
          unit: 'mg',
          methodProcedureRef: 'EURAMET cg-18',
          calculationMethodology: 'GUM linear model with Type A repeatability + Type B resolution',
          coverageProbabilityPct: 95,
          components: [
            {
              symbol: 'u_rep',
              description: 'Repeatability std dev',
              componentType: 'TYPE_A',
              distribution: 'NORMAL',
              inputValue: 0.3,
              unit: 'mg',
              divisor: 1,
              sensitivityCoeff: 1,
              degreesOfFreedom: 9,
            },
            {
              symbol: 'u_res',
              description: 'Readability half-width',
              componentType: 'TYPE_B',
              distribution: 'RECTANGULAR',
              inputValue: 0.5,
              unit: 'mg',
              sensitivityCoeff: 1,
            },
          ],
        },
      }),
    );
    expect(createRes.status).toBe(201);
    const budgetId = ((await createRes.json()) as { data: { id: string } }).data.id;
    const saved = await getDb().uncertaintyBudget.findUniqueOrThrow({ where: { id: budgetId } });
    expect(Number(saved.combinedUncertainty)).toBeGreaterThan(0.35);
    expect(Number(saved.expandedUncertainty)).toBeGreaterThan(Number(saved.combinedUncertainty));

    // Approve & lock
    expect(
      (
        await callRoute(
          ubApprovePost,
          buildRequest(`/api/v1/uncertainty/budgets/${budgetId}/approve`, {
            method: 'POST',
            actor: qaManagerReauth,
          }),
          { id: budgetId },
        )
      ).status,
    ).toBe(200);

    // Direct SQL UPDATE on approved budget MUST fail via trg_uncertainty_budgets_guard
    await expect(
      getDb()
        .$executeRaw`UPDATE uncertainty_budgets SET title = 'Tampered Title' WHERE id = ${budgetId}::uuid`,
    ).rejects.toThrow();

    // Revising creates a new v2 DRAFT cleanly
    const revRes = await callRoute(
      ubRevisePost,
      buildRequest(`/api/v1/uncertainty/budgets/${budgetId}/revise`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          notes: 'Updated tolerance component',
          components: [
            {
              symbol: 'u_rep',
              description: 'Repeatability updated',
              componentType: 'TYPE_A',
              distribution: 'NORMAL',
              inputValue: 0.25,
              unit: 'mg',
              divisor: 1,
              sensitivityCoeff: 1,
              degreesOfFreedom: 9,
            },
          ],
        },
      }),
      { id: budgetId },
    );
    expect(revRes.status).toBe(201);
    const revPayload = (await revRes.json()) as { data: { versionNumber: number } };
    expect(revPayload.data.versionNumber).toBe(2);
  });

  it('ISO-04: quarantines nonconforming equipment, blocks release before CAPA verification, and enforces document security', async () => {
    const eqId = await makeEquipment('NC1');
    const ncRes = await callRoute(
      ncPost,
      buildRequest('/api/v1/nonconformities', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          equipmentId: eqId,
          sourceType: 'OUT_OF_TOLERANCE',
          severity: 'HIGH',
          title: 'As-found span drift out of tolerance',
          description: 'Measured +0.015 mm against ±0.003 mm tolerance limit',
          immediateContainment: 'Tagged Out of Service and quarantined',
          restrictEquipment: true,
        },
      }),
    );
    expect(ncRes.status).toBe(201);
    const ncId = ((await ncRes.json()) as { data: { id: string } }).data.id;
    expect((await getDb().equipment.findUniqueOrThrow({ where: { id: eqId } })).currentStatus).toBe(
      'OUT_OF_SERVICE',
    );

    const capaRes = await callRoute(
      capaPost,
      buildRequest('/api/v1/capas', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          nonconformityId: ncId,
          title: 'Adjust zero span and re-verify gauge blocks',
          actionPlan: 'Service transducer assembly and run full 5-point re-calibration',
          targetDate: '2027-01-15',
        },
      }),
    );
    expect(capaRes.status).toBe(201);
    const capaId = ((await capaRes.json()) as { data: { id: string } }).data.id;

    // Premature release MUST be blocked while CAPA is OPEN
    expect(
      (
        await callRoute(
          ncReleasePost,
          buildRequest(`/api/v1/nonconformities/${ncId}/release`, {
            method: 'POST',
            actor: qaManagerReauth,
            body: {
              releaseDecision: 'RELEASE_UNRESTRICTED',
              closureNotes: 'Attempted premature release',
            },
          }),
          { id: ncId },
        )
      ).status,
    ).toBe(409);

    // Complete impact assessment & verify CAPA effective -> release & return to service succeeds
    expect(
      (
        await callRoute(
          ncPatch,
          buildRequest('/api/v1/nonconformities', {
            method: 'PATCH',
            actor: qaEngineer,
            body: {
              id: ncId,
              status: 'IMPACT_ASSESSMENT',
              impactAssessmentSummary:
                'Reviewed batches WO-101..104; measurements within tolerance margin.',
              affectedRecordsScope: 'Production Work Orders WO-101 through WO-104',
            },
          }),
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await callRoute(
          capaPatch,
          buildRequest('/api/v1/capas', {
            method: 'PATCH',
            actor: qaManagerReauth,
            body: {
              id: capaId,
              status: 'VERIFIED_EFFECTIVE',
              effectivenessReviewNotes: '5-point post-repair check passed within tolerance',
            },
          }),
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await callRoute(
          ncReleasePost,
          buildRequest(`/api/v1/nonconformities/${ncId}/release`, {
            method: 'POST',
            actor: qaManagerReauth,
            body: {
              releaseDecision: 'RELEASE_UNRESTRICTED',
              closureNotes: 'Verified effective and calibration check passed',
            },
          }),
          { id: ncId },
        )
      ).status,
    ).toBe(200);

    // Controlled document security: reject spoofed EXE magic bytes, allow real PDF, block VIEWER from confidential download
    const spoofForm = new FormData();
    spoofForm.set('docCode', `SOP-SPOOF-${uniqueSuffix('sp').slice(-5)}`);
    spoofForm.set('title', 'Spoof Binary');
    spoofForm.set('docType', 'SOP');
    spoofForm.set('summaryOfChanges', 'Malicious payload test');
    spoofForm.set(
      'file',
      new File([Buffer.from('MZ\x90\x00not-a-pdf')], 'evil.pdf', { type: 'application/pdf' }),
    );
    expect(
      (
        await callRoute(
          docPost,
          buildRequest('/api/v1/documents/controlled', {
            method: 'POST',
            actor: qaEngineer,
            body: spoofForm,
          }),
        )
      ).status,
    ).toBe(400);

    const validPdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const expectedSha = createHash('sha256').update(validPdfBytes).digest('hex');
    const validForm = new FormData();
    validForm.set('docCode', `SOP-CONF-${uniqueSuffix('cd').slice(-5)}`);
    validForm.set('title', 'Confidential Calibration Procedure');
    validForm.set('docType', 'CALIBRATION_PROCEDURE');
    validForm.set('isConfidential', 'true');
    validForm.set('summaryOfChanges', 'Initial confidential SOP release');
    validForm.set(
      'file',
      new File([validPdfBytes], 'confidential-sop.pdf', { type: 'application/pdf' }),
    );
    const createdDocRes = await callRoute(
      docPost,
      buildRequest('/api/v1/documents/controlled', {
        method: 'POST',
        actor: qaEngineer,
        body: validForm,
      }),
    );
    expect(createdDocRes.status).toBe(201);
    const { documentId, revisionId } = (
      (await createdDocRes.json()) as {
        data: { documentId: string; revisionId: string };
      }
    ).data;

    // Approve revision (immutable via trg_doc_revisions_guard)
    expect(
      (
        await callRoute(
          docRevPatch,
          buildRequest(`/api/v1/documents/controlled/${documentId}/revisions`, {
            method: 'PATCH',
            actor: qaManagerReauth,
            body: { revisionId, action: 'APPROVE' },
          }),
          { id: documentId },
        )
      ).status,
    ).toBe(200);

    // Tampering with approved document revision in SQL fails via DB trigger
    await expect(
      getDb()
        .$executeRaw`UPDATE document_revisions SET summary_of_changes = 'Silently overwritten' WHERE id = ${revisionId}::uuid`,
    ).rejects.toThrow();

    // VIEWER cannot download confidential SOP (403); QA Manager can download with exact SHA-256 header
    expect(
      (
        await callRoute(
          docDownloadGet,
          buildRequest(`/api/v1/documents/controlled/revisions/${revisionId}/download`, {
            actor: viewer,
          }),
          { revId: revisionId },
        )
      ).status,
    ).toBe(403);

    const downloadRes = await callRoute(
      docDownloadGet,
      buildRequest(`/api/v1/documents/controlled/revisions/${revisionId}/download`, {
        actor: qaManagerReauth,
      }),
      { revId: revisionId },
    );
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers.get('x-document-sha256')).toBe(expectedSha);

    // Drafting a second revision succeeds while preserving approved Rev 1
    const rev2Res = await callRoute(
      docRevPost,
      buildRequest(`/api/v1/documents/controlled/${documentId}/revisions`, {
        method: 'POST',
        actor: qaEngineer,
        body: { summaryOfChanges: 'Clause 7.2 annual method update' },
      }),
      { id: documentId },
    );
    expect(rev2Res.status).toBe(201);
  });

  it('SEC-05: blocks MFA re-enrollment when enabled, rejects cross-equipment certificates, and audits activity views', async () => {
    const enrolledActor = await createTestActor('ADMIN', {
      mfaEnabled: true,
      reauthenticated: true,
    });
    const reEnrollRes = await callRoute(
      mfaEnrollStartPost,
      buildRequest('/api/v1/auth/mfa/enroll/start', {
        method: 'POST',
        actor: enrolledActor,
      }),
    );
    expect(reEnrollRes.status).toBe(409);

    const notReauthRes = await callRoute(
      mfaEnrollStartPost,
      buildRequest('/api/v1/auth/mfa/enroll/start', {
        method: 'POST',
        actor: adminNoReauth,
      }),
    );
    expect(notReauthRes.status).toBe(403);

    // Cross-equipment certificate attachment must be rejected
    const eqA = await makeEquipment('CERT-A');
    const eqB = await makeEquipment('CERT-B');
    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const certForm = new FormData();
    certForm.set('equipmentId', eqA);
    certForm.set('file', new File([pdfBytes], 'cal-a.pdf', { type: 'application/pdf' }));
    const certUploadRes = await callRoute(
      certPost,
      buildRequest('/api/v1/certificates', {
        method: 'POST',
        actor: qaEngineer,
        body: certForm,
      }),
    );
    expect(certUploadRes.status).toBe(201);
    const certAId = ((await certUploadRes.json()) as { data: { id: string } }).data.id;

    const crossAttachRes = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqB}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-02-01',
          result: 'PASS',
          performedByType: 'INTERNAL',
          performedByName: 'Metrology Lab',
          certificateId: certAId,
        },
      }),
      { id: eqB },
    );
    expect(crossAttachRes.status).toBe(400);

    // Viewing user activity must write USER_ACTIVITY_VIEWED audit record
    const actRes = await callRoute(
      userActivityGet,
      buildRequest(`/api/v1/admin/users/${qaEngineer.id}/activity`, {
        actor: superAdmin,
      }),
      { id: qaEngineer.id },
    );
    expect(actRes.status).toBe(200);
    const actAudit = await getDb().auditLog.findFirst({
      where: {
        actorUserId: superAdmin.id,
        action: 'USER_ACTIVITY_VIEWED',
        entityId: qaEngineer.id,
      },
    });
    expect(actAudit).not.toBeNull();
  });

  it('ISO-05: supports QR labels, calibration observations, ILAC G24 persistence, CSV/JSON budget export, and derived status sorting', async () => {
    const eqId = await makeEquipment('ISO5');

    // QR label generation
    const labelRes = await callRoute(
      eqLabelGet,
      buildRequest(`/api/v1/equipment/${eqId}/label`, { actor: viewer }),
      { id: eqId },
    );
    expect(labelRes.status).toBe(200);
    const labelBody = (await labelRes.json()) as {
      data: { equipmentId: string; qrSvg: string; qrPayload: string };
    };
    expect(labelBody.data.equipmentId).toBe(eqId);
    expect(labelBody.data.qrSvg).toContain('<svg');
    expect(labelBody.data.qrPayload).toContain(`/equipment/${eqId}`);

    // Record calibration + technical measurement observations (ISO 7.5)
    const calRes = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${eqId}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-01-15',
          nextDueDate: '2026-12-31',
          result: 'PASS',
          performedByType: 'INTERNAL',
          performedByName: 'Internal Metrology Lab',
        },
      }),
      { id: eqId },
    );
    expect(calRes.status).toBe(201);
    const calId = ((await calRes.json()) as { data: { id: string } }).data.id;

    const obsCreateRes = await callRoute(
      calObsPost,
      buildRequest(`/api/v1/calibrations/${calId}/observations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          pointLabel: '10.000 mm',
          nominalValue: 10,
          measuredValue: 10.002,
          unit: 'mm',
          toleranceMin: -0.005,
          toleranceMax: 0.005,
          expandedUncertainty: 0.001,
          passed: true,
          notes: '20.0 C controlled room',
        },
      }),
      { id: calId },
    );
    expect(obsCreateRes.status).toBe(201);
    const obsCreated = (await obsCreateRes.json()) as { data: { measurementError: number } };
    expect(obsCreated.data.measurementError).toBeCloseTo(0.002, 6);

    const obsListRes = await callRoute(
      calObsGet,
      buildRequest(`/api/v1/calibrations/${calId}/observations`, { actor: viewer }),
      { id: calId },
    );
    expect(obsListRes.status).toBe(200);
    const obsRows = (await obsListRes.json()) as { data: { pointLabel: string }[] };
    expect(obsRows.data.some((o) => o.pointLabel === '10.000 mm')).toBe(true);

    // ILAC G24 review persistence & interval update
    const ilacGetRes = await callRoute(
      eqIlacGet,
      buildRequest(`/api/v1/equipment/${eqId}/ilac-g24`, { actor: viewer }),
      { id: eqId },
    );
    expect(ilacGetRes.status).toBe(200);

    const ilacPostRes = await callRoute(
      eqIlacPost,
      buildRequest(`/api/v1/equipment/${eqId}/ilac-g24`, {
        method: 'POST',
        actor: qaManagerReauth,
        body: {
          proposedIntervalDays: 180,
          technicalJustification:
            'High-frequency production floor usage requires semi-annual ILAC G24 verification.',
          applyImmediately: true,
        },
      }),
      { id: eqId },
    );
    expect(ilacPostRes.status).toBe(201);
    const updatedEq = await getDb().equipment.findUniqueOrThrow({ where: { id: eqId } });
    expect(updatedEq.calibrationIntervalDays).toBe(180);

    // Export uncertainty budget (JSON + RFC4180 formula-neutralized CSV)
    const expUbRes = await callRoute(
      ubPost,
      buildRequest('/api/v1/uncertainty/budgets', {
        method: 'POST',
        actor: qaEngineer,
        body: {
          budgetCode: `UB-EXP-${uniqueSuffix('ex').slice(-5).toUpperCase()}`,
          title: 'CSV Injection Safe Export Budget',
          measurand: 'Length',
          unit: 'mm',
          equipmentId: eqId,
          methodProcedureRef: 'SOP-76-02',
          calculationMethodology: 'GUM uncertainty budget export check',
          coverageProbabilityPct: 95,
          components: [
            {
              symbol: 'u_std',
              description: '=1+1 formula guard test',
              componentType: 'TYPE_B',
              distribution: 'RECTANGULAR',
              inputValue: 0.002,
              unit: 'mm',
              sensitivityCoeff: 1,
              sourceReference: '+CMD',
            },
          ],
        },
      }),
    );
    expect(expUbRes.status).toBe(201);
    const expUbId = ((await expUbRes.json()) as { data: { id: string } }).data.id;

    const csvRes = await callRoute(
      ubExportGet,
      buildRequest(`/api/v1/uncertainty/budgets/${expUbId}/export?format=csv`, { actor: viewer }),
      { id: expUbId },
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    const csvText = await csvRes.text();
    expect(csvText).toContain("'=1+1 formula guard test");
    expect(csvText).toContain("'+CMD");

    const jsonRes = await callRoute(
      ubExportGet,
      buildRequest(`/api/v1/uncertainty/budgets/${expUbId}/export?format=json`, { actor: viewer }),
      { id: expUbId },
    );
    expect(jsonRes.status).toBe(200);

    // Derived currentStatus SQL sort works in both directions
    for (const sortDir of ['asc', 'desc']) {
      const sortRes = await callRoute(
        eqListGet,
        buildRequest(`/api/v1/equipment?sortBy=currentStatus&sortDir=${sortDir}`, {
          actor: viewer,
        }),
      );
      expect(sortRes.status).toBe(200);
    }
  });
});
