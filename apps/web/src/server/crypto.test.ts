import { afterEach, describe, expect, it } from 'vitest';
import { resetEnvCacheForTests } from './env';
import {
  constantTimeEqual,
  decryptSecret,
  encryptSecret,
  hashPassword,
  randomOpaqueToken,
  rotateEncryptedSecret,
  sha256Hex,
  verifyDummyPassword,
  verifyPassword,
} from './crypto';

process.env.APP_URL ??= 'http://127.0.0.1:3100';
process.env.DATABASE_URL ??= 'postgresql://toolcare_app:dev-only@127.0.0.1:54329/toolcare_test';
process.env.SESSION_SECRET ??= 'unit-test-session-secret-0123456789abcdef';
process.env.MFA_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
process.env.SMTP_HOST ??= '127.0.0.1';
process.env.SMTP_PORT ??= '1025';
process.env.SMTP_FROM ??= 'noreply@example.com';
process.env.STORAGE_PATH ??= './.local/certs-test';
process.env.COMPANY_NAME ??= 'Unit Test Co';

describe('crypto utilities', () => {
  it('hashes and verifies passwords with Argon2id and rejects mismatches', async () => {
    const hash = await hashPassword('Strong-Unit-Password-2026!');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'Strong-Unit-Password-2026!')).toBe(true);
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
    expect(await verifyPassword('not-a-hash', 'anything')).toBe(false);
    await expect(verifyDummyPassword('candidate')).resolves.toBeUndefined();
  });

  it('produces SHA-256 hex, opaque tokens, and constant-time equality', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    const t1 = randomOpaqueToken(32);
    const t2 = randomOpaqueToken(32);
    expect(t1).not.toBe(t2);
    expect(constantTimeEqual(t1, t1)).toBe(true);
    expect(constantTimeEqual(t1, t2)).toBe(false);
    expect(constantTimeEqual('short', 'much-longer')).toBe(false);
  });

  it('encrypts and decrypts MFA secrets with AES-256-GCM and rejects tampering', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const encrypted = encryptSecret(secret);
    expect(decryptSecret(encrypted)).toBe(secret);

    const tampered = new Uint8Array(encrypted);
    tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 0xff;
    expect(() => decryptSecret(tampered)).toThrow();
    expect(() => decryptSecret(new Uint8Array(10))).toThrow();
  });

  const originalKey = process.env.MFA_ENCRYPTION_KEY;
  const originalPrevKey = process.env.MFA_ENCRYPTION_KEY_PREVIOUS;

  afterEach(() => {
    process.env.MFA_ENCRYPTION_KEY = originalKey;
    if (originalPrevKey === undefined) {
      delete process.env.MFA_ENCRYPTION_KEY_PREVIOUS;
    } else {
      process.env.MFA_ENCRYPTION_KEY_PREVIOUS = originalPrevKey;
    }
    resetEnvCacheForTests();
  });

  it('decrypts legacy secrets with MFA_ENCRYPTION_KEY_PREVIOUS and rotates ciphertext (F-024)', () => {
    const oldKey = Buffer.alloc(32, 7).toString('base64');
    const newKey = Buffer.alloc(32, 19).toString('base64');
    process.env.MFA_ENCRYPTION_KEY = oldKey;
    delete process.env.MFA_ENCRYPTION_KEY_PREVIOUS;
    resetEnvCacheForTests();

    const secret = 'JBSWY3DPEHPK3PXP_ROTATE';
    const ciphertextUnderOldKey = encryptSecret(secret);

    process.env.MFA_ENCRYPTION_KEY = newKey;
    process.env.MFA_ENCRYPTION_KEY_PREVIOUS = oldKey;
    resetEnvCacheForTests();

    expect(decryptSecret(ciphertextUnderOldKey)).toBe(secret);
    const reEncrypted = rotateEncryptedSecret(ciphertextUnderOldKey);

    delete process.env.MFA_ENCRYPTION_KEY_PREVIOUS;
    resetEnvCacheForTests();

    expect(() => decryptSecret(ciphertextUnderOldKey)).toThrow();
    expect(decryptSecret(reEncrypted)).toBe(secret);
  });
});
