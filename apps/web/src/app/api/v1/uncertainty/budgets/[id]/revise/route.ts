import { z } from 'zod';
import { PROBABILITY_DISTRIBUTIONS, UNCERTAINTY_COMPONENT_TYPES, isUuid } from '@toolcare/domain';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { reviseUncertaintyBudget } from '@/server/uncertainty-service';

const reviseSchema = z.object({
  notes: z.string().trim().max(2000).nullable().optional(),
  coverageProbabilityPct: z.number().min(68).max(99.9).optional(),
  components: z
    .array(
      z.object({
        symbol: z.string().trim().min(1).max(30),
        description: z.string().trim().min(2).max(200),
        componentType: z.enum(UNCERTAINTY_COMPONENT_TYPES),
        distribution: z.enum(PROBABILITY_DISTRIBUTIONS),
        inputValue: z.number().finite().min(0),
        unit: z.string().trim().min(1).max(40),
        divisor: z.number().finite().positive().nullable().optional(),
        sensitivityCoeff: z.number().finite().optional(),
        degreesOfFreedom: z.number().int().positive().nullable().optional(),
        sourceReference: z.string().trim().max(200).nullable().optional(),
      }),
    )
    .min(1)
    .max(40),
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'uncertainty:create' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, reviseSchema);
    const data = await reviseUncertaintyBudget(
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
