import { describe, expect, it } from 'vitest';
import { isUuid, newUuidV7 } from './uuid';

describe('newUuidV7', () => {
  it('generates valid version-7 RFC 9562 UUIDs', () => {
    const id = newUuidV7(1_766_700_000_000);
    expect(isUuid(id)).toBe(true);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('orders monotonically across increasing timestamps', () => {
    const earlier = newUuidV7(1_700_000_000_000);
    const later = newUuidV7(1_700_000_001_000);
    expect(earlier < later).toBe(true);
  });

  it('produces unique values at the same millisecond', () => {
    const seen = new Set(Array.from({ length: 100 }, () => newUuidV7(1_700_000_000_000)));
    expect(seen.size).toBe(100);
  });
});

describe('isUuid', () => {
  it('accepts valid UUIDs and rejects malformed strings', () => {
    expect(isUuid('01950f40-1234-7abc-8def-0123456789ab')).toBe(true);
    expect(isUuid('not-a-uuid')).toBe(false);
    expect(isUuid('')).toBe(false);
  });
});
