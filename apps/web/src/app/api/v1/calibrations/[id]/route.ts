import { isUuid } from '@toolcare/domain';
import { actorScopeFromSession } from '@/server/authorization';
import { getCalibrationById } from '@/server/calibration-service';
import { requestIdFrom } from '@/server/http';
import { AppError, defineApiRoute } from '@/server/route-guard';

/**
 * Append-only calibration record endpoint (AC-CAL-04).
 * PUT, PATCH and DELETE explicitly return 405 Method Not Allowed with Allow: GET.
 */
function methodNotAllowed(request: Request): Response {
  const requestId = requestIdFrom(request.headers);
  return Response.json(
    {
      error: {
        code: 'CONFLICT',
        message: 'Calibration records are append-only and cannot be modified or deleted.',
        requestId,
      },
    },
    {
      status: 405,
      headers: { Allow: 'GET', 'Cache-Control': 'no-store', 'X-Request-Id': requestId },
    },
  );
}

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'calibration:read' },
  async ({ params, session, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await getCalibrationById(params.id, undefined, actorScopeFromSession(session));
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export async function PUT(request: Request): Promise<Response> {
  return methodNotAllowed(request);
}

export async function PATCH(request: Request): Promise<Response> {
  return methodNotAllowed(request);
}

export async function DELETE(request: Request): Promise<Response> {
  return methodNotAllowed(request);
}
