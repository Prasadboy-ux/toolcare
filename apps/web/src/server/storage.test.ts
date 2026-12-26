import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalPrivateStorageAdapter, isValidStorageKey, resolveStorageRoot } from './storage';

describe('LocalPrivateStorageAdapter (AC-CRT-04)', () => {
  let tempDir: string | undefined;

  afterEach(async () => {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
      tempDir = undefined;
    }
  });

  it('stores, reads, and deletes files using random UUIDv7 sharded keys', async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'toolcare-storage-'));
    const adapter = new LocalPrivateStorageAdapter(tempDir);
    const payload = Buffer.from('%PDF-1.7\nhello');
    const { storageKey } = await adapter.put('pdf', payload, new Date('2026-12-26T00:00:00Z'));

    expect(storageKey).toMatch(/^2026\/12\/[0-9a-f-]{36}\.pdf$/);
    expect(isValidStorageKey(storageKey)).toBe(true);
    expect(await adapter.get(storageKey)).toEqual(payload);
    await adapter.delete(storageKey);
    // Deleting an already-removed key is idempotent.
    await expect(adapter.delete(storageKey)).resolves.toBeUndefined();
  });

  it('rejects path traversal and malformed storage keys', async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'toolcare-storage-'));
    const adapter = new LocalPrivateStorageAdapter(tempDir);
    expect(isValidStorageKey('../secret.pdf')).toBe(false);
    expect(isValidStorageKey('2026/12/../../secret.pdf')).toBe(false);
    await expect(adapter.get('../secret.pdf')).rejects.toThrow();
  });

  it('resolves relative STORAGE_PATH from workspace root and rejects paths inside apps/web/public', () => {
    const repoRoot = path.resolve(import.meta.dirname, '../../../..');
    const fromRoot = resolveStorageRoot('./.local/certs', repoRoot);
    const fromWeb = resolveStorageRoot('./.local/certs', path.join(repoRoot, 'apps', 'web'));
    expect(fromWeb).toBe(fromRoot);
    expect(fromRoot).toBe(path.join(repoRoot, '.local', 'certs'));

    expect(() => resolveStorageRoot('./apps/web/public/uploads', repoRoot)).toThrow(
      /outside the public web root/i,
    );
  });
});
