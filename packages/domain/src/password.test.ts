import { describe, expect, it } from 'vitest';
import { checkPasswordPolicy, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from './password';

describe('checkPasswordPolicy', () => {
  it('accepts strong passphrases without artificial composition rules', () => {
    expect(checkPasswordPolicy('maple river lamp clock')).toEqual({ ok: true });
    expect(checkPasswordPolicy('a'.repeat(MIN_PASSWORD_LENGTH - 1) + 'b')).toEqual({ ok: true });
    expect(checkPasswordPolicy('x'.repeat(MAX_PASSWORD_LENGTH - 1) + 'y')).toEqual({ ok: true });
  });

  it('rejects too-short and too-long passwords', () => {
    expect(checkPasswordPolicy('short123')).toEqual({ ok: false, reason: 'TOO_SHORT' });
    expect(checkPasswordPolicy('a'.repeat(MAX_PASSWORD_LENGTH) + 'b')).toEqual({
      ok: false,
      reason: 'TOO_LONG',
    });
  });

  it('rejects common breached passwords case-insensitively', () => {
    expect(checkPasswordPolicy('Password1234')).toEqual({ ok: false, reason: 'COMMON_PASSWORD' });
    expect(checkPasswordPolicy('123456789012')).toEqual({ ok: false, reason: 'COMMON_PASSWORD' });
  });

  it('rejects single-character repetition', () => {
    expect(checkPasswordPolicy('zzzzzzzzzzzz')).toEqual({
      ok: false,
      reason: 'REPEATED_CHARACTER',
    });
  });
});
