import { z } from 'zod';
import { isIsoDate, isUuid } from '@toolcare/domain';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { addSupplierAccreditationScope } from '@/server/traceability-service';

const schema = z.object({
  quantityMeasured: z.string().trim().min(2).max(120),
  instrumentCategory: z.string().trim().min(2).max(120),
  minRange: z.number().finite().nullable().optional(),
  maxRange: z.number().finite().nullable().optional(),
  unit: z.string().trim().min(1).max(40),
  cmcUncertainty: z.string().trim().min(1).max(150),
  verifiedOn: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'supplier:manage' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, schema);
    const data = await addSupplierAccreditationScope(
      { id: session.user.id, ipAddress, requestId },
      params.id,
      body,
    );
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
