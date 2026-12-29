import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { getEnv } from '@/server/env';
import {
  addControlledDocumentRevision,
  approveOrObsoleteDocumentRevision,
} from '@/server/qms-governance-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.object({
  summaryOfChanges: z.string().trim().min(2).max(2000),
  distributedToRoles: z.array(z.string().max(40)).optional(),
});

const patchSchema = z.object({
  revisionId: z.uuid(),
  action: z.enum(['APPROVE', 'OBSOLETE']),
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'document:create' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
    if (contentType.includes('multipart/form-data')) {
      const maxBytes = getEnv().UPLOAD_MAX_BYTES;
      const form = await request.formData();
      const summaryOfChanges = String(form.get('summaryOfChanges') ?? '').trim();
      if (summaryOfChanges.length < 2) {
        throw new AppError('VALIDATION_FAILED', [{ field: 'summaryOfChanges', issue: 'required' }]);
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
      const data = await addControlledDocumentRevision(
        scopedActor(session, ipAddress, requestId),
        params.id,
        { summaryOfChanges, attachment },
      );
      return Response.json(
        { data },
        { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
      );
    }

    const body = await parseJsonBody(request, createSchema);
    const data = await addControlledDocumentRevision(
      scopedActor(session, ipAddress, requestId),
      params.id,
      body,
    );
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'document:approve', requireReauth: true },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, patchSchema);
    await approveOrObsoleteDocumentRevision(
      { id: session.user.id, ipAddress, requestId },
      body.revisionId,
      body.action,
    );
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
