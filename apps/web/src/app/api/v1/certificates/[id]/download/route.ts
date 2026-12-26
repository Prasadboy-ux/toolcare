import { isUuid } from '@toolcare/domain';
import { downloadCertificate } from '@/server/certificates-service';
import { attachmentContentDisposition } from '@/server/file-validation';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'certificate:read' },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const file = await downloadCertificate(
      { id: session.user.id, ipAddress, requestId },
      params.id,
    );
    const body = new Uint8Array(file.bytes);
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': attachmentContentDisposition(file.originalFilename),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        'X-Request-Id': requestId,
      },
    });
  },
);
