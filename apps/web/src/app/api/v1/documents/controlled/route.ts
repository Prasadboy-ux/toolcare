import { z } from 'zod';
import { CONTROLLED_DOC_TYPES } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import { getEnv } from '@/server/env';
import { createControlledDocument, listControlledDocuments } from '@/server/qms-governance-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const jsonSchema = z.object({
  docCode: z.string().trim().min(2).max(60),
  title: z.string().trim().min(2).max(200),
  docType: z.enum(CONTROLLED_DOC_TYPES),
  departmentId: z.uuid().nullable().optional(),
  isConfidential: z.boolean().optional(),
  retentionYears: z.number().int().min(1).max(50).optional(),
  summaryOfChanges: z.string().trim().min(2).max(2000),
  distributedToRoles: z.array(z.string().max(40)).optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'document:read' },
  async ({ session, requestId }) => {
    const data = await listControlledDocuments({ scope: actorScopeFromSession(session) });
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'document:create' },
  async ({ request, session, ipAddress, requestId }) => {
    const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
    if (contentType.includes('multipart/form-data')) {
      const maxBytes = getEnv().UPLOAD_MAX_BYTES;
      const rawLength = request.headers.get('content-length');
      if (rawLength) {
        const len = Number.parseInt(rawLength, 10);
        if (Number.isFinite(len) && len > maxBytes + 128 * 1024) {
          throw new AppError('VALIDATION_FAILED', [{ field: 'file', issue: 'file_too_large' }]);
        }
      }
      const form = await request.formData();
      const parsed = jsonSchema.safeParse({
        docCode: String(form.get('docCode') ?? ''),
        title: String(form.get('title') ?? ''),
        docType: String(form.get('docType') ?? 'SOP'),
        isConfidential: form.get('isConfidential') === 'true',
        retentionYears: form.get('retentionYears') ? Number(form.get('retentionYears')) : undefined,
        summaryOfChanges: String(form.get('summaryOfChanges') ?? 'Initial release'),
      });
      if (!parsed.success) {
        throw new AppError(
          'VALIDATION_FAILED',
          parsed.error.issues.map((i) => ({ field: i.path.join('.') || 'body', issue: i.message })),
        );
      }
      const file = form.get('file');
      let attachment:
        { rawFilename: string; bytes: Buffer; declaredMimeType?: string | null } | undefined;
      if (file instanceof File && file.size > 0) {
        if (file.size > maxBytes) {
          throw new AppError('VALIDATION_FAILED', [{ field: 'file', issue: 'file_too_large' }]);
        }
        attachment = {
          rawFilename: file.name,
          bytes: Buffer.from(await file.arrayBuffer()),
          declaredMimeType: file.type || null,
        };
      }
      const data = await createControlledDocument(scopedActor(session, ipAddress, requestId), {
        ...parsed.data,
        attachment,
      });
      return Response.json(
        { data },
        { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
      );
    }

    const body = await parseJsonBody(request, jsonSchema);
    const data = await createControlledDocument(scopedActor(session, ipAddress, requestId), body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
