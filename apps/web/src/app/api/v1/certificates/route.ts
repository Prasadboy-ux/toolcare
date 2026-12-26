import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { listCertificates, uploadCertificate } from '@/server/certificates-service';
import { AppError, defineApiRoute, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  equipmentId: z.uuid().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'certificate:read' },
  async ({ request, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const data = await listCertificates({ equipmentId: query.equipmentId });
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'certificate:upload' },
  async ({ request, session, ipAddress, requestId }) => {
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

    const rawEquipmentId = formData.get('equipmentId');
    let equipmentId: string | null = null;
    if (typeof rawEquipmentId === 'string' && rawEquipmentId.trim().length > 0) {
      if (!isUuid(rawEquipmentId.trim())) {
        throw new AppError('VALIDATION_FAILED', [{ field: 'equipmentId', issue: 'invalid_uuid' }]);
      }
      equipmentId = rawEquipmentId.trim();
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const result = await uploadCertificate(
      { id: session.user.id, ipAddress, requestId },
      {
        rawFilename: file.name,
        bytes,
        declaredMimeType: file.type || null,
        equipmentId,
      },
    );

    return Response.json(
      {
        data: result.certificate,
        meta: { duplicateSha256Warning: result.duplicateSha256Warning },
      },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
