import { describe, expect, it } from 'vitest';
import {
  CALIBRATION_STAGES,
  CALIBRATION_STAGE_LABELS,
  ISO_17025_CLAUSE_CATALOG,
  asSha256Hex,
  isSha256Hex,
  sanitizeRedirectPath,
  type AssertEqual,
  type SafeDto,
} from './types';

interface RawUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  mfaSecretEncrypted: string | null;
  mfaPendingSecretEncrypted: string | null;
  recoveryCodes: string[];
  createdAt: Date;
}

type SanitizedUserDto = SafeDto<RawUserRecord>;

const _noSecretsOnUserDto: AssertEqual<
  SanitizedUserDto,
  {
    id: string;
    email: string;
    createdAt: string;
  }
> = true;
void _noSecretsOnUserDto;

describe('domain types & security sanitizers', () => {
  it('validates SHA-256 hex digests consistently', () => {
    const valid = 'A'.repeat(64);
    expect(isSha256Hex(valid)).toBe(true);
    expect(asSha256Hex(valid)).toBe('a'.repeat(64));
    expect(isSha256Hex('deadbeef')).toBe(false);
    expect(() => asSha256Hex('not-a-hash')).toThrow();
  });

  it('blocks open redirects while preserving valid in-app paths', () => {
    expect(sanitizeRedirectPath('/equipment?page=2')).toBe('/equipment?page=2');
    expect(sanitizeRedirectPath('/admin/security#alerts')).toBe('/admin/security#alerts');

    // External & protocol-relative & backslash bypass attempts
    expect(sanitizeRedirectPath('https://evil.example/phish')).toBe('/');
    expect(sanitizeRedirectPath('//evil.example/phish')).toBe('/');
    expect(sanitizeRedirectPath('/\\evil.example')).toBe('/');
    expect(sanitizeRedirectPath('/%2f/evil.example')).toBe('/');
    expect(sanitizeRedirectPath('javascript:alert(1)')).toBe('/');
    expect(sanitizeRedirectPath('/\r\nSet-Cookie: a=b')).toBe('/');
    expect(sanitizeRedirectPath('/api/v1/admin/users')).toBe('/');
    expect(sanitizeRedirectPath('/api/v1/admin/users', { allowApi: true })).toBe(
      '/api/v1/admin/users',
    );
    expect(sanitizeRedirectPath('', { fallback: '/overview' })).toBe('/overview');
  });

  it('defines labels for all 12 calibration workflow stages and unique ISO clauses', () => {
    expect(CALIBRATION_STAGES).toHaveLength(12);
    expect(Object.keys(CALIBRATION_STAGE_LABELS).sort()).toEqual([...CALIBRATION_STAGES].sort());

    const clauseNumbers = ISO_17025_CLAUSE_CATALOG.map((c) => c.clauseNumber);
    expect(new Set(clauseNumbers).size).toBe(clauseNumbers.length);
    expect(clauseNumbers).toContain('4.1');
    expect(clauseNumbers).toContain('6.5');
    expect(clauseNumbers).toContain('7.6');
    expect(clauseNumbers).toContain('8.9');
  });
});
