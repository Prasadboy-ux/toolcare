/**
 * Stable API error envelope (API_SPECIFICATION.md section 2).
 *
 * Messages are fixed per code. They never echo user input, internal identifiers or stack traces
 * (SEC-11), and login failures always use INVALID_CREDENTIALS whatever the cause.
 */

export const API_ERRORS = {
  VALIDATION_FAILED: { status: 400, message: 'Request is invalid.' },
  UNAUTHENTICATED: { status: 401, message: 'Authentication is required.' },
  INVALID_CREDENTIALS: { status: 401, message: 'Invalid credentials.' },
  FORBIDDEN: { status: 403, message: 'You do not have permission to perform this action.' },
  NOT_FOUND: { status: 404, message: 'The requested resource was not found.' },
  CONFLICT: { status: 409, message: 'The request conflicts with the current state.' },
  REAUTH_REQUIRED: { status: 403, message: 'Re-authentication is required for this action.' },
  RATE_LIMITED: { status: 429, message: 'Too many requests. Try again later.' },
  INTERNAL_ERROR: { status: 500, message: 'An unexpected error occurred.' },
} as const;

export type ApiErrorCode = keyof typeof API_ERRORS;

export interface ApiErrorDetail {
  field: string;
  issue: string;
}

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: ApiErrorDetail[];
    requestId: string;
  };
}

export function apiErrorBody(
  code: ApiErrorCode,
  requestId: string,
  details?: ApiErrorDetail[],
): ApiErrorBody {
  const body: ApiErrorBody = { error: { code, message: API_ERRORS[code].message, requestId } };
  if (details && details.length > 0) body.error.details = details;
  return body;
}

export function apiErrorResponse(
  code: ApiErrorCode,
  requestId: string,
  details?: ApiErrorDetail[],
): Response {
  return Response.json(apiErrorBody(code, requestId, details), {
    status: API_ERRORS[code].status,
    headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId },
  });
}

const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The request ID assigned by the proxy. A missing or malformed value gets a fresh ID, so a client
 * can never inject arbitrary text into logs or audit rows through this header.
 */
export function requestIdFrom(headers: Headers): string {
  const candidate = headers.get('x-request-id');
  return candidate && REQUEST_ID_PATTERN.test(candidate)
    ? candidate.toLowerCase()
    : crypto.randomUUID();
}
