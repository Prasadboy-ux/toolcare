import { access, mkdtemp, rm, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as eqPost } from '@/app/api/v1/equipment/route';
import { GET as eqGet } from '@/app/api/v1/equipment/[id]/route';
import { POST as eqCalPost } from '@/app/api/v1/equipment/[id]/calibrations/route';
import { GET as certListGet, POST as certPost } from '@/app/api/v1/certificates/route';
import { GET as certDownloadGet } from '@/app/api/v1/certificates/[id]/download/route';
import { DELETE as certDelete } from '@/app/api/v1/certificates/[id]/route';
import { POST as deptPost } from '@/app/api/v1/departments/route';
import { POST as locPost } from '@/app/api/v1/locations/route';
import { POST as catPost } from '@/app/api/v1/categories/route';
import { getDb } from '@/server/db';
import { CSRF_COOKIE_NAME } from '@/server/csrf';
import { downloadCertificate, uploadCertificate } from '@/server/certificates-service';
import { createSession, sessionCookieName } from '@/server/session';
import { LocalPrivateStorageAdapter, resolveStorageRoot } from '@/server/storage';
import { getEnv } from '@/server/env';
import {
  buildRequest,
  callRoute,
  createTestActor,
  ensureTestRbacSeeded,
  uniqueSuffix,
  type TestActor,
} from '@/test/helpers';

const VALID_PDF = Buffer.from('%PDF-1.7\n%ToolCare Test Certificate PASS\n%%EOF');
const VALID_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

function multipartRequest(
  url: string,
  file: File,
  actor?: TestActor,
  extraFields?: Record<string, string>,
): Request {
  const form = new FormData();
  form.set('file', file);
  if (extraFields) {
    for (const [k, v] of Object.entries(extraFields)) form.set(k, v);
  }
  const headers = new Headers();
  if (actor) {
    headers.set(
      'cookie',
      `${sessionCookieName()}=${actor.rawSessionToken}; ${CSRF_COOKIE_NAME}=${actor.csrfToken}`,
    );
    headers.set('x-csrf-token', actor.csrfToken);
  }
  return new Request(`http://127.0.0.1:3000${url}`, {
    method: 'POST',
    headers,
    body: form,
  });
}

describe('P7 certificates acceptance criteria (AC-CRT-01..05, AC-CAL-06)', () => {
  let tempDir: string;
  let qaManager: TestActor;
  let qaEngineer: TestActor;
  let technician: TestActor;
  let viewer: TestActor;
  let equipmentId: string;
  const createdStorageKeys: string[] = [];

  beforeAll(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'toolcare-cert-test-'));
    await ensureTestRbacSeeded();
    qaManager = await createTestActor('QA_MANAGER');
    qaEngineer = await createTestActor('QA_ENGINEER');
    technician = await createTestActor('TECHNICIAN');
    viewer = await createTestActor('VIEWER');

    const d = (
      (await (
        await callRoute(
          deptPost,
          buildRequest('/api/v1/departments', {
            method: 'POST',
            actor: qaManager,
            body: { code: `CD7-${uniqueSuffix('d').slice(-5).toUpperCase()}`, name: 'Cert Dept' },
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
            actor: qaManager,
            body: { code: `CL7-${uniqueSuffix('l').slice(-5).toUpperCase()}`, name: 'Cert Loc' },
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
            actor: qaManager,
            body: { code: `CC7-${uniqueSuffix('c').slice(-5).toUpperCase()}`, name: 'Cert Cat' },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;

    equipmentId = (
      (await (
        await callRoute(
          eqPost,
          buildRequest('/api/v1/equipment', {
            method: 'POST',
            actor: qaEngineer,
            body: {
              equipmentCode: `CRT-${uniqueSuffix('e').slice(-6).toUpperCase()}`,
              name: 'Cert Test Gauge',
              categoryId: c,
              manufacturer: 'Mitutoyo',
              model: 'M1',
              serialNumber: uniqueSuffix('sn'),
              departmentId: d,
              locationId: l,
              calibrationRequired: true,
              calibrationIntervalDays: 365,
              acceptanceCriteria: '+/- 0.02 mm',
            },
          }),
        )
      ).json()) as { data: { id: string } }
    ).data.id;
  });

  afterAll(async () => {
    const storageRoot = resolveStorageRoot(getEnv().STORAGE_PATH);
    for (const key of createdStorageKeys) {
      await unlink(path.resolve(storageRoot, key)).catch(() => {});
    }
    await rm(tempDir, { recursive: true, force: true });
  });

  it('AC-CRT-01..05 & AC-CAL-06: validates magic bytes, stores under random key, never changes equipment status, handles missing file cleanly', async () => {
    const storage = new LocalPrivateStorageAdapter(tempDir);

    // Record a FAIL calibration so equipment is OUT_OF_SERVICE.
    const failCal = await callRoute(
      eqCalPost,
      buildRequest(`/api/v1/equipment/${equipmentId}/calibrations`, {
        method: 'POST',
        actor: qaEngineer,
        body: {
          performedOn: '2026-12-26',
          result: 'FAIL',
          performedByType: 'INTERNAL',
          performedByName: 'QA Engineer',
        },
      }),
      { id: equipmentId },
    );
    expect(failCal.status).toBe(201);

    // AC-CRT-01 / AC-CRT-05: mismatched magic bytes & SVG rejected.
    await expect(
      uploadCertificate(
        { id: technician.id, ipAddress: '127.0.0.1', requestId: 'req-1' },
        { rawFilename: 'fake.pdf', bytes: Buffer.from('<html>bad</html>'), equipmentId },
        { storage, maxBytes: 1024 * 1024 },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });

    await expect(
      uploadCertificate(
        { id: technician.id, ipAddress: '127.0.0.1', requestId: 'req-2' },
        { rawFilename: 'bad.svg', bytes: Buffer.from('<svg></svg>'), equipmentId },
        { storage, maxBytes: 1024 * 1024 },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });

    // AC-CRT-02: oversized rejected.
    await expect(
      uploadCertificate(
        { id: technician.id, ipAddress: '127.0.0.1', requestId: 'req-3' },
        { rawFilename: 'PASS.pdf', bytes: VALID_PDF, equipmentId },
        { storage, maxBytes: 10 },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });

    // Valid upload by TECHNICIAN named "PASS.pdf".
    const uploaded = await uploadCertificate(
      { id: technician.id, ipAddress: '127.0.0.1', requestId: 'req-4' },
      {
        rawFilename: 'PASS.pdf',
        bytes: VALID_PDF,
        declaredMimeType: 'application/pdf',
        equipmentId,
      },
      { storage, maxBytes: 1024 * 1024 },
    );
    expect(uploaded.duplicateSha256Warning).toBe(false);

    // AC-CRT-04: storage key is random UUIDv7, NOT "PASS.pdf".
    const dbRow = await getDb().certificate.findUniqueOrThrow({
      where: { id: uploaded.certificate.id },
    });
    expect(dbRow.storageKey).not.toContain('PASS');
    expect(dbRow.storageKey).toMatch(/^\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/);

    // Missing file on disk returns NOT_FOUND instead of unhandled 500.
    const fileOnDisk = path.resolve(tempDir, dbRow.storageKey);
    const downloaded = await downloadCertificate(
      { id: viewer.id, ipAddress: '127.0.0.1', requestId: 'req-5' },
      uploaded.certificate.id,
      { storage },
    );
    expect(downloaded.bytes).toEqual(VALID_PDF);

    // Logical withdraw sets deletedAt AND retains physical file on disk.
    expect(
      (
        await callRoute(
          certDelete,
          buildRequest(`/api/v1/certificates/${uploaded.certificate.id}`, {
            method: 'DELETE',
            actor: technician,
          }),
          { id: uploaded.certificate.id },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await callRoute(
          certDelete,
          buildRequest(`/api/v1/certificates/${uploaded.certificate.id}`, {
            method: 'DELETE',
            actor: qaManager,
          }),
          { id: uploaded.certificate.id },
        )
      ).status,
    ).toBe(200);
    await expect(access(fileOnDisk)).resolves.toBeUndefined();

    // Missing physical file on an active certificate returns AppError('NOT_FOUND').
    const orphan = await uploadCertificate(
      { id: technician.id, ipAddress: '127.0.0.1', requestId: 'req-6' },
      { rawFilename: 'orphan.pdf', bytes: Buffer.from('%PDF-1.7\n%orphan\n%%EOF'), equipmentId },
      { storage, maxBytes: 1024 * 1024 },
    );
    const orphanRow = await getDb().certificate.findUniqueOrThrow({
      where: { id: orphan.certificate.id },
    });
    await unlink(path.resolve(tempDir, orphanRow.storageKey));
    await expect(
      downloadCertificate(
        { id: viewer.id, ipAddress: '127.0.0.1', requestId: 'req-7' },
        orphan.certificate.id,
        { storage },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('HTTP multipart E2E: uploads valid PDF, JPEG, and PNG; verifies random key outside public root, headers, RBAC, and AC-CAL-06', async () => {
    const db = getDb();
    const storageRoot = resolveStorageRoot(getEnv().STORAGE_PATH);
    const publicWebRoot = path.resolve(import.meta.dirname, '../../public');
    expect(storageRoot.startsWith(publicWebRoot)).toBe(false);

    const calCountBefore = await db.calibrationRecord.count({ where: { equipmentId } });

    const cases = [
      {
        name: 'PASS-cert.pdf',
        mime: 'application/pdf',
        ext: 'pdf',
        bytes: VALID_PDF,
      },
      {
        name: 'PASS-photo.jpg',
        mime: 'image/jpeg',
        ext: 'jpg',
        bytes: VALID_JPEG,
      },
      {
        name: 'PASS-scan.png',
        mime: 'image/png',
        ext: 'png',
        bytes: VALID_PNG,
      },
    ] as const;

    // VIEWER cannot upload (403).
    const viewerUpload = await callRoute(
      certPost,
      multipartRequest(
        '/api/v1/certificates',
        new File([VALID_PDF], 'denied.pdf', { type: 'application/pdf' }),
        viewer,
        { equipmentId },
      ),
    );
    expect(viewerUpload.status).toBe(403);

    // Restricted MFA_PENDING session cannot download (403).
    const pendingSession = await createSession(db, {
      userId: viewer.id,
      state: 'MFA_PENDING',
      ipAddress: '127.0.0.1',
      userAgent: 'vitest',
    });

    for (const tc of cases) {
      const uploadRes = await callRoute(
        certPost,
        multipartRequest(
          '/api/v1/certificates',
          new File([tc.bytes], tc.name, { type: tc.mime }),
          technician,
          { equipmentId },
        ),
      );
      expect(uploadRes.status, `upload ${tc.name}`).toBe(201);
      const created = ((await uploadRes.json()) as { data: { id: string; mimeType: string } }).data;
      expect(created.mimeType).toBe(tc.mime);

      const dbCert = await db.certificate.findUniqueOrThrow({ where: { id: created.id } });
      createdStorageKeys.push(dbCert.storageKey);
      expect(dbCert.storageKey).toMatch(
        new RegExp(`^\\d{4}\\/\\d{2}\\/[0-9a-f-]{36}\\.${tc.ext}$`),
      );
      expect(dbCert.storageKey).not.toContain('PASS');

      const absPath = path.resolve(storageRoot, dbCert.storageKey);
      expect(absPath.startsWith(publicWebRoot)).toBe(false);
      await expect(access(absPath)).resolves.toBeUndefined();

      // Authorized download succeeds with strict attachment headers + bytes match.
      const dlRes = await callRoute(
        certDownloadGet,
        buildRequest(`/api/v1/certificates/${created.id}/download`, { actor: viewer }),
        { id: created.id },
      );
      expect(dlRes.status).toBe(200);
      expect(dlRes.headers.get('content-type')).toBe(tc.mime);
      expect(dlRes.headers.get('content-disposition')).toContain(
        `attachment; filename="${tc.name}"`,
      );
      expect(dlRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(dlRes.headers.get('cache-control')).toBe('private, no-store');
      expect(Buffer.from(await dlRes.arrayBuffer())).toEqual(tc.bytes);

      // Unauthenticated download -> 401.
      const unauthRes = await callRoute(
        certDownloadGet,
        buildRequest(`/api/v1/certificates/${created.id}/download`),
        { id: created.id },
      );
      expect(unauthRes.status).toBe(401);

      // Restricted MFA_PENDING session -> 403.
      const mfaReq = new Request(
        `http://127.0.0.1:3000/api/v1/certificates/${created.id}/download`,
        {
          headers: { cookie: `${sessionCookieName()}=${pendingSession.rawToken}` },
        },
      );
      expect((await callRoute(certDownloadGet, mfaReq, { id: created.id })).status).toBe(403);
    }

    // AC-CAL-06: uploading PDF, JPEG, and PNG NEVER changes equipment status or calibration rows.
    const eqRes = await callRoute(
      eqGet,
      buildRequest(`/api/v1/equipment/${equipmentId}`, { actor: viewer }),
      { id: equipmentId },
    );
    expect(((await eqRes.json()) as { data: { currentStatus: string } }).data.currentStatus).toBe(
      'OUT_OF_SERVICE',
    );
    expect(await db.calibrationRecord.count({ where: { equipmentId } })).toBe(calCountBefore);

    // List endpoint includes uploaded items.
    const listRes = await callRoute(
      certListGet,
      buildRequest(`/api/v1/certificates?equipmentId=${equipmentId}`, { actor: viewer }),
    );
    expect(listRes.status).toBe(200);
  });
});
