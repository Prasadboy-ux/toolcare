import { hash, verify } from '@node-rs/argon2';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { getEnv } from './env';

/**
 * Cryptographic utilities (AUTHENTICATION_AUTHORIZATION.md §1.1, §1.5, §1.6, SEC-06, SEC-14):
 * - Argon2id password hashing with dummy verification on unknown users to equalize timing.
 * - SHA-256 hex hashing for session, reset, activation and recovery tokens.
 * - AES-256-GCM encryption at rest for TOTP secrets using MFA_ENCRYPTION_KEY (32 bytes base64).
 */

const ARGON2_OPTIONS = {
  memoryCost: 19_456, // 19 MiB (OWASP Argon2id baseline)
  timeCost: 2,
  outputLen: 32,
  parallelism: 1,
} as const;

let cachedDummyHash: Promise<string> | undefined;

function getDummyHash(): Promise<string> {
  cachedDummyHash ??= hash('toolcare-dummy-timing-equalization-value', ARGON2_OPTIONS);
  return cachedDummyHash;
}

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, candidate: string): Promise<boolean> {
  try {
    return await verify(passwordHash, candidate, ARGON2_OPTIONS);
  } catch {
    return false;
  }
}

/** Performs an Argon2id verification against a cached dummy hash when a user does not exist. */
export async function verifyDummyPassword(candidate: string): Promise<void> {
  const dummy = await getDummyHash();
  await verifyPassword(dummy, candidate);
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Generates a cryptographically strong base64url opaque token (`byteLength` default 32 = 256 bits). */
export function randomOpaqueToken(byteLength: number = 32): string {
  return randomBytes(byteLength).toString('base64url');
}

export function constantTimeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) {
    // Compare against itself to keep branch behavior uniform.
    timingSafeEqual(aBuf, aBuf);
    return false;
  }
  return timingSafeEqual(aBuf, bBuf);
}

function getMfaKey(): Buffer {
  return Buffer.from(getEnv().MFA_ENCRYPTION_KEY, 'base64');
}

function getPreviousMfaKey(): Buffer | null {
  const prev = getEnv().MFA_ENCRYPTION_KEY_PREVIOUS;
  return prev ? Buffer.from(prev, 'base64') : null;
}

const IV_BYTES = 12;
const TAG_BYTES = 16;

function decryptWithKey(key: Buffer, iv: Buffer, tag: Buffer, ciphertext: Buffer): string {
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

/** Encrypts a UTF-8 secret with AES-256-GCM. Format: [12B IV][16B auth tag][ciphertext]. */
export function encryptSecret(plaintext: string): Uint8Array<ArrayBuffer> {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', getMfaKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([iv, tag, ciphertext]);
  const copy = new ArrayBuffer(combined.length);
  const view = new Uint8Array(copy);
  view.set(combined);
  return view;
}

export function decryptSecret(encrypted: Uint8Array): string {
  const buf = Buffer.from(encrypted);
  if (buf.length <= IV_BYTES + TAG_BYTES) {
    throw new Error('Encrypted secret payload is too short.');
  }
  const iv = buf.subarray(0, IV_BYTES);
  const tag = buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = buf.subarray(IV_BYTES + TAG_BYTES);
  try {
    return decryptWithKey(getMfaKey(), iv, tag, ciphertext);
  } catch (primaryError) {
    const prevKey = getPreviousMfaKey();
    if (!prevKey) throw primaryError;
    return decryptWithKey(prevKey, iv, tag, ciphertext);
  }
}

/** Re-encrypts an existing ciphertext under the active primary MFA encryption key during rotation. */
export function rotateEncryptedSecret(encrypted: Uint8Array): Uint8Array<ArrayBuffer> {
  const plaintext = decryptSecret(encrypted);
  return encryptSecret(plaintext);
}
