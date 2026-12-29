import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import { listCertificates, uploadCertificate } from '@/server/certificates-service';
import { getEnv } from '@/server/env';
import { AppError, defineApiRoute, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  equipmentId: z.uuid().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'certificate:read' },
  async ({ request, session, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const data = await listCertificates({
      equipmentId: query.equipmentId,
      scope: actorScopeFromSession(session),
    });
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'certificate:upload' },
  async ({ request, session, ipAddress, requestId }) => {
    const maxBytes = getEnv().UPLOAD_MAX_BYTES;
    const rawLength = request.headers.get('content-length');
    if (rawLength) {
      const contentLength = Number.parseInt(rawLength, 10);
      // Reject excessively oversized uploads before parsing multipart into memory.
      if (Number.isFinite(contentLength) && contentLength > maxBytes + 128 * 1024) {
        throw new AppError('VALIDATION_FAILED', [{ field: 'file', issue: 'file_too_large' }]);
      }
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new AppError('VALIDATION_FAILED', [{ field: 'body', issue: 'invalid_multipart' }]);
    }

    const file = formData.get('file');
    if (!(file instanceof File)) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'file', issue: 'required' }]);
    }
    if (file.size <= 0) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'file', issue: 'empty_file' }]);
    }
    if (file.size > maxBytes) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'file', issue: 'file_too_large' }]);
    }

    const rawEquipmentId = formData.get('equipmentId');
    let equipmentId: string | null = null;
    if (typeof rawEquipmentId === 'string' && rawEquipmentId.trim().length > 0) {
      if (!isUuid(rawEquipmentId.trim())) {
        throw new AppError('VALIDATION_FAILED', [{ field: 'equipmentId', issue: 'invalid_uuid' }]);
      }
      equipmentId = rawEquipmentId.trim();
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const result = await uploadCertificate(scopedActor(session, ipAddress, requestId), {
      rawFilename: file.name,
      bytes,
      declaredMimeType: file.type || null,
      equipmentId,
    });

    return Response.json(
      {
        data: result.certificate,
        meta: { duplicateSha256Warning: result.duplicateSha256Warning },
      },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
