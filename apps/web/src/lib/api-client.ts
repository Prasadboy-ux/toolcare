/**
 * Same-origin API client that attaches the double-submit `X-CSRF-Token` header on mutating
 * requests and parses ToolCare's uniform error envelope.
 */

export interface ApiClientError {
  readonly code: string;
  readonly message: string;
  readonly details?: readonly { field: string; issue: string }[];
  readonly requestId?: string;
}

export type ApiResult<T> =
  | { readonly ok: true; readonly data: T; readonly status: number }
  | { readonly ok: false; readonly error: ApiClientError; readonly status: number };

export function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === 'toolcare_csrf') {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

export async function apiRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; body?: unknown } = {},
): Promise<ApiResult<T>> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (method !== 'GET') {
    const csrf = readCsrfCookie();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  const init: RequestInit = { method, headers, credentials: 'same-origin' };
  if (options.body instanceof FormData) {
    init.body = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    return {
      ok: false,
      status: 0,
      error: {
        code: 'NETWORK_ERROR',
        message: 'Could not reach the server. Check your connection and try again.',
      },
    };
  }

  const json = (await response.json().catch(() => null)) as (T & { error?: ApiClientError }) | null;

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: json?.error ?? {
        code: 'INTERNAL_ERROR',
        message: 'The request could not be completed.',
      },
    };
  }
  return { ok: true, data: (json ?? ({} as T)) as T, status: response.status };
}
