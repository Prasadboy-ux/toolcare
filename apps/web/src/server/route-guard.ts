import { hasPermission, type Permission } from '@toolcare/domain';
import type { SessionState } from '@toolcare/db';
import type { ZodType } from 'zod';
import { clientIpFromHeaders, writeAuditLog } from './audit';
import { verifyCsrfTokenAsync } from './csrf';
import { getDb } from './db';
import { getEnv } from './env';
import { apiErrorResponse, requestIdFrom } from './http';
import { getLogger } from './logger';
import { GENERAL_API_LIMIT_PER_MIN, checkSlidingWindowLimit } from './rate-limit';
import {
  getSessionFromRequest,
  isRecentlyReauthenticated,
  type AuthenticatedSession,
} from './session';

/**
 * Typed API route wrapper (AUTHENTICATION_AUTHORIZATION.md §2.3, SEC-03, SEC-11).
 *
 * Every `/api/v1` route handler MUST be declared via `defineApiRoute` so authorization, CSRF,
 * Origin/Sec-Fetch-Site checks, session state (including C-13 MFA_ENROLL_REQUIRED / MFA_PENDING
 * isolation), re-authentication, rate limiting, Zod validation, and uniform error handling cannot
 * be accidentally skipped.
 */

export class AppError extends Error {
  readonly code:
    | 'VALIDATION_FAILED'
    | 'UNAUTHENTICATED'
    | 'INVALID_CREDENTIALS'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'CONFLICT'
    | 'REAUTH_REQUIRED'
    | 'RATE_LIMITED';
  readonly details?: { field: string; issue: string }[];

  constructor(code: AppError['code'], details?: { field: string; issue: string }[]) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}

export interface RouteContext<TParams = Record<string, string>> {
  readonly request: Request;
  readonly params: TParams;
  readonly requestId: string;
  readonly ipAddress: string | null;
}

export interface AuthenticatedRouteContext<
  TParams = Record<string, string>,
> extends RouteContext<TParams> {
  readonly session: AuthenticatedSession;
}

export interface RouteRateLimitOption {
  readonly limit: number;
  readonly windowMs: number;
  readonly keyPrefix: string;
}

type RouteAuthOption =
  | {
      readonly auth: 'public';
      /** Enable double-submit CSRF enforcement on public state-changing endpoints (e.g. login, reset). */
      readonly requireCsrf?: boolean;
      /** Optional IP/request sliding-window rate limit for unauthenticated mutating routes. */
      readonly rateLimit?: RouteRateLimitOption;
    }
  | {
      readonly auth: 'session';
      /** Explicit allow-list of session states. Defaults to `['ACTIVE']` only. */
      readonly allowedStates?: readonly SessionState[];
      /** Required permission. If omitted on an ACTIVE session, any authenticated user may call. */
      readonly permission?: Permission;
      /** Enforce step-up re-authentication within REAUTH_WINDOW_MINUTES (AUTH §2.5). */
      readonly requireReauth?: boolean;
      /** Whether to check double-submit CSRF header on non-safe methods. Default true. */
      readonly requireCsrf?: boolean;
      /** Optional stricter per-user rate limit layered on top of general 300/min API limit. */
      readonly rateLimit?: RouteRateLimitOption;
    };

export type RouteHandler<TParams = Record<string, string>> = (
  ctx: RouteContext<TParams>,
) => Promise<Response>;

export type AuthRouteHandler<TParams = Record<string, string>> = (
  ctx: AuthenticatedRouteContext<TParams>,
) => Promise<Response>;

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ALLOWED_FETCH_SITES = new Set(['same-origin', 'same-site', 'none']);

function hasValidRequestOrigin(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && !ALLOWED_FETCH_SITES.has(secFetchSite.trim().toLowerCase())) {
    return false;
  }
  const originHeader = request.headers.get('origin');
  if (!originHeader) {
    return true;
  }
  try {
    const incomingOrigin = new URL(originHeader).origin;
    const reqOrigin = new URL(request.url).origin;
    const appOrigin = new URL(getEnv().APP_URL).origin;
    return incomingOrigin === reqOrigin || incomingOrigin === appOrigin;
  } catch {
    return false;
  }
}

async function verifyRequestCsrf(request: Request): Promise<boolean> {
  const env = getEnv();
  return verifyCsrfTokenAsync(request, {
    isProduction: env.NODE_ENV === 'production',
    hmacSecret: env.SESSION_SECRET,
    previousHmacSecret: env.SESSION_SECRET_PREVIOUS,
    requireSigned: false,
  });
}

export interface DefinedApiRouteHandler<TParams = Record<string, string>> {
  (request: Request): Promise<Response>;
  (request: Request, context: { params: Promise<TParams> }): Promise<Response>;
}

export function defineApiRoute<TParams = Record<string, string>>(
  options: Extract<RouteAuthOption, { auth: 'public' }>,
  handler: RouteHandler<TParams>,
): DefinedApiRouteHandler<TParams>;

export function defineApiRoute<TParams = Record<string, string>>(
  options: Exclude<RouteAuthOption, { auth: 'public' }>,
  handler: AuthRouteHandler<TParams>,
): DefinedApiRouteHandler<TParams>;

export function defineApiRoute<TParams = Record<string, string>>(
  options: RouteAuthOption,
  handler: RouteHandler<TParams> | AuthRouteHandler<TParams>,
): DefinedApiRouteHandler<TParams> {
  return async (request: Request, nextContext?: { params: Promise<TParams> }) => {
    const requestId = requestIdFrom(request.headers);
    const ipAddress = clientIpFromHeaders(request.headers);
    const params = nextContext?.params ? await nextContext.params : ({} as TParams);

    try {
      if (MUTATING_METHODS.has(request.method) && !hasValidRequestOrigin(request)) {
        return apiErrorResponse('FORBIDDEN', requestId);
      }

      if (options.auth === 'public') {
        if (options.requireCsrf && MUTATING_METHODS.has(request.method)) {
          if (!(await verifyRequestCsrf(request))) {
            return apiErrorResponse('FORBIDDEN', requestId);
          }
        }
        if (options.rateLimit) {
          const subject = ipAddress ?? 'unknown';
          if (
            !checkSlidingWindowLimit(
              `${options.rateLimit.keyPrefix}:${subject}`,
              options.rateLimit.limit,
              options.rateLimit.windowMs,
            )
          ) {
            return apiErrorResponse('RATE_LIMITED', requestId);
          }
        }
        return await (handler as RouteHandler<TParams>)({
          request,
          params,
          requestId,
          ipAddress,
        });
      }

      const session = await getSessionFromRequest(request);
      if (!session) {
        return apiErrorResponse('UNAUTHENTICATED', requestId);
      }

      const allowedStates = options.allowedStates ?? (['ACTIVE'] as const);
      if (!allowedStates.includes(session.state)) {
        return apiErrorResponse('FORBIDDEN', requestId);
      }

      // Per-user general API rate limit (API_SPECIFICATION.md §15: 300/min).
      if (!checkSlidingWindowLimit(`api:${session.user.id}`, GENERAL_API_LIMIT_PER_MIN, 60_000)) {
        return apiErrorResponse('RATE_LIMITED', requestId);
      }

      // Optional tighter rate limit for sensitive / privileged operations.
      if (
        options.rateLimit &&
        !checkSlidingWindowLimit(
          `${options.rateLimit.keyPrefix}:${session.user.id}`,
          options.rateLimit.limit,
          options.rateLimit.windowMs,
        )
      ) {
        return apiErrorResponse('RATE_LIMITED', requestId);
      }

      // Double-submit CSRF check for state-changing authenticated calls.
      if (options.requireCsrf !== false && MUTATING_METHODS.has(request.method)) {
        if (!(await verifyRequestCsrf(request))) {
          return apiErrorResponse('FORBIDDEN', requestId);
        }
      }

      // RBAC permission check.
      if (options.permission && !hasPermission(session.user.role, options.permission)) {
        await getDb().$transaction(async (tx) => {
          await writeAuditLog(tx, {
            actorUserId: session.user.id,
            action: 'ACCESS_DENIED',
            entityType: 'api',
            ipAddress,
            requestId,
            summary: {
              method: request.method,
              path: new URL(request.url).pathname,
              requiredPermission: options.permission,
              actorRole: session.user.role,
            },
          });
        });
        return apiErrorResponse('FORBIDDEN', requestId);
      }

      // Step-up re-authentication check (AUTH §2.5, D-04).
      if (options.requireReauth && !isRecentlyReauthenticated(session)) {
        return apiErrorResponse('REAUTH_REQUIRED', requestId);
      }

      return await (handler as AuthRouteHandler<TParams>)({
        request,
        params,
        requestId,
        ipAddress,
        session,
      });
    } catch (error) {
      if (error instanceof AppError) {
        return apiErrorResponse(error.code, requestId, error.details);
      }
      getLogger().error(
        { requestId, errName: error instanceof Error ? error.name : 'unknown' },
        'unhandled API error',
      );
      return apiErrorResponse('INTERNAL_ERROR', requestId);
    }
  };
}

/** Parses and validates a JSON request body with Zod, throwing AppError(VALIDATION_FAILED). */
export async function parseJsonBody<T>(request: Request, schema: ZodType<T>): Promise<T> {
  const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
  if (
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data')
  ) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'body', issue: 'json_required' }]);
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new AppError('VALIDATION_FAILED', [{ field: 'body', issue: 'invalid_json' }]);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION_FAILED',
      parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        issue: issue.message,
      })),
    );
  }
  return parsed.data;
}

/** Parses query parameters through a Zod schema, throwing AppError(VALIDATION_FAILED). */
export function parseSearchParams<T>(url: URL, schema: ZodType<T>): T {
  const raw: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    raw[key] = value;
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION_FAILED',
      parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'query',
        issue: issue.message,
      })),
    );
  }
  return parsed.data;
}
