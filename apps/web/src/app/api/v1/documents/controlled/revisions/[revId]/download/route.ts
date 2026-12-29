import { isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { attachmentContentDisposition } from '@/server/file-validation';
import { downloadControlledRevisionStream } from '@/server/qms-governance-service';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute<{ revId: string }>(
  { auth: 'session', permission: 'document:read' },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.revId)) throw new AppError('NOT_FOUND');
    const file = await downloadControlledRevisionStream(
      scopedActor(session, ipAddress, requestId),
      params.revId,
    );
    return new Response(file.stream, {
      status: 200,
      headers: {
        'Content-Type': file.mimeType,
        'Content-Length': String(file.sizeBytes),
        'Content-Disposition': attachmentContentDisposition(file.originalFilename),
        'X-Document-SHA256': file.sha256,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        'X-Request-Id': requestId,
      },
    });
  },
);
