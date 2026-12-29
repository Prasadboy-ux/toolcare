import { isUuid } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import { getGeneratedCertificateById } from '@/server/certificate-generation-service';
import { downloadCertificateStream } from '@/server/certificates-service';
import { attachmentContentDisposition } from '@/server/file-validation';
import { AppError, defineApiRoute } from '@/server/route-guard';

/** Streams the controlled PDF generated for a certificate from private storage. */
export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'certificate:read' },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const cert = await getGeneratedCertificateById(
      params.id,
      undefined,
      actorScopeFromSession(session),
    );
    const file = await downloadCertificateStream(
      scopedActor(session, ipAddress, requestId),
      cert.pdfCertificateId,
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
