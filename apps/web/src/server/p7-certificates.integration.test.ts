import { access, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as eqPost } from '@/app/api/v1/equipment/route';
import { GET as eqGet } from '@/app/api/v1/equipment/[id]/route';
import { POST as eqCalPost } from '@/app/api/v1/equipment/[id]/calibrations/route';
import { GET as certListGet } from '@/app/api/v1/certificates/route';
import { GET as certDownloadGet } from '@/app/api/v1/certificates/[id]/download/route';
import { DELETE as certDelete } from '@/app/api/v1/certificates/[id]/route';
import { POST as deptPost } from '@/app/api/v1/departments/route';
import { POST as locPost } from '@/app/api/v1/locations/route';
import { POST as catPost } from '@/app/api/v1/categories/route';
import { getDb } from '@/server/db';
import { downloadCertificate, uploadCertificate } from '@/server/certificates-service';
import { LocalPrivateStorageAdapter } from '@/server/storage';
import {
  buildRequest,
  callRoute,
  createTestActor,
  ensureTestRbacSeeded,
  uniqueSuffix,
  type TestActor,
} from '@/test/helpers';

const VALID_PDF = Buffer.from('%PDF-1.7\n%ToolCare Test Certificate PASS\n%%EOF');

describe('P7 certificates acceptance criteria (AC-CRT-01..05, AC-CAL-06)', () => {
  let tempDir: string;
  let qaManager: TestActor;
  let qaEngineer: TestActor;
  let technician: TestActor;
  let viewer: TestActor;
  let equipmentId: string;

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
    await rm(tempDir, { recursive: true, force: true });
  });

  it('AC-CRT-01..05 & AC-CAL-06: validates magic bytes, stores under random key, never changes equipment status, logical delete keeps file', async () => {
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

    // AC-CAL-06: uploading PASS.pdf did NOT change equipment status from OUT_OF_SERVICE.
    const eqStatus = (
      (await (
        await callRoute(
          eqGet,
          buildRequest(`/api/v1/equipment/${equipmentId}`, { actor: viewer }),
          {
            id: equipmentId,
          },
        )
      ).json()) as { data: { currentStatus: string } }
    ).data.currentStatus;
    expect(eqStatus).toBe('OUT_OF_SERVICE');

    // Download returns original bytes and logs CERTIFICATE_DOWNLOADED.
    const downloaded = await downloadCertificate(
      { id: viewer.id, ipAddress: '127.0.0.1', requestId: 'req-5' },
      uploaded.certificate.id,
      { storage },
    );
    expect(downloaded.bytes).toEqual(VALID_PDF);

    // Unauthenticated download rejected (AC-CRT-03).
    expect(
      (
        await callRoute(
          certDownloadGet,
          buildRequest(`/api/v1/certificates/${uploaded.certificate.id}/download`),
          { id: uploaded.certificate.id },
        )
      ).status,
    ).toBe(401);

    // List works for viewer.
    expect(
      (await callRoute(certListGet, buildRequest('/api/v1/certificates', { actor: viewer })))
        .status,
    ).toBe(200);

    // TECHNICIAN cannot withdraw (certificate:delete = QA_MANAGER+).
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

    // QA_MANAGER logical withdraw sets deletedAt AND retains physical file on disk.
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

    const fileOnDisk = path.resolve(tempDir, dbRow.storageKey);
    await expect(access(fileOnDisk)).resolves.toBeUndefined();
  });
});
