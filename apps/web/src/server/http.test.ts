import { describe, expect, it } from 'vitest';
import {
  API_ERRORS,
  apiErrorBody,
  apiErrorResponse,
  requestIdFrom,
  type ApiErrorCode,
} from './http';

describe('apiErrorBody', () => {
  it('matches the documented envelope', () => {
    expect(
      apiErrorBody('VALIDATION_FAILED', 'req-1', [{ field: 'equipmentCode', issue: 'required' }]),
    ).toEqual({
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Request is invalid.',
        details: [{ field: 'equipmentCode', issue: 'required' }],
        requestId: 'req-1',
      },
    });
  });

  it('omits details when there are none', () => {
    expect(apiErrorBody('NOT_FOUND', 'req-1').error).not.toHaveProperty('details');
    expect(apiErrorBody('NOT_FOUND', 'req-1', []).error).not.toHaveProperty('details');
  });
});

describe('apiErrorResponse', () => {
  it.each(Object.keys(API_ERRORS) as ApiErrorCode[])(
    '%s uses its mapped status and no-store',
    async (code) => {
      const response = apiErrorResponse(code, 'req-1');
      expect(response.status).toBe(API_ERRORS[code].status);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('x-request-id')).toBe('req-1');
      const body = (await response.json()) as { error: { code: string } };
      expect(body.error.code).toBe(code);
    },
  );

  it('keeps messages generic: no stack traces, paths or SQL words', () => {
    for (const { message } of Object.values(API_ERRORS)) {
      expect(message).not.toMatch(/stack|at \w+\.|\/|select |prisma|postgres/i);
    }
  });
});

describe('requestIdFrom', () => {
  it('keeps a well-formed ID', () => {
    const id = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
    expect(requestIdFrom(new Headers({ 'x-request-id': id }))).toBe(id);
  });

  it('replaces missing or malicious IDs', () => {
    const uuid = /^[0-9a-f-]{36}$/;
    expect(requestIdFrom(new Headers())).toMatch(uuid);
    expect(requestIdFrom(new Headers({ 'x-request-id': '<script>alert(1)</script>' }))).toMatch(
      uuid,
    );
    expect(requestIdFrom(new Headers({ 'x-request-id': 'x'.repeat(500) }))).toMatch(uuid);
  });
});
