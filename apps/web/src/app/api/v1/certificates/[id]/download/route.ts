import { isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { downloadCertificateStream } from '@/server/certificates-service';
import { attachmentContentDisposition } from '@/server/file-validation';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'certificate:read' },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const file = await downloadCertificateStream(
      scopedActor(session, ipAddress, requestId),
      params.id,
    );
    return new Response(file.stream, {
      status: 200,
      headers: {
        'Content-Type': file.mimeType,
        'Content-Length': String(file.sizeBytes),
        'Content-Disposition': attachmentContentDisposition(file.originalFilename),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        'X-Request-Id': requestId,
      },
    });
  },
);
