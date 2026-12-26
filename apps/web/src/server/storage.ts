import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { newUuidV7 } from '@toolcare/domain';
import { getEnv } from './env';

/**
 * Private file storage adapter (FILE_STORAGE_DESIGN.md §1, §3, AC-CRT-04).
 * Uses sharded random UUIDv7 storage keys outside the web root; original filenames are NEVER used
 * in filesystem paths.
 */

export interface StorageAdapter {
  put(extension: 'pdf' | 'jpg' | 'png', bytes: Buffer, now?: Date): Promise<{ storageKey: string }>;
  get(storageKey: string): Promise<Buffer>;
  delete(storageKey: string): Promise<void>;
}

const STORAGE_KEY_PATTERN = /^\d{4}\/\d{2}\/[0-9a-f-]{36}\.(pdf|jpg|png)$/;

export function isValidStorageKey(key: string): boolean {
  return STORAGE_KEY_PATTERN.test(key) && !key.includes('..');
}

export class LocalPrivateStorageAdapter implements StorageAdapter {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(storageKey: string): string {
    if (!isValidStorageKey(storageKey)) {
      throw new Error('Invalid storage key.');
    }
    const target = path.resolve(this.rootDir, storageKey);
    if (!target.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new Error('Storage path traversal blocked.');
    }
    return target;
  }

  async put(
    extension: 'pdf' | 'jpg' | 'png',
    bytes: Buffer,
    now: Date = new Date(),
  ): Promise<{ storageKey: string }> {
    const year = String(now.getUTCFullYear());
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const storageKey = `${year}/${month}/${newUuidV7(now.getTime())}.${extension}`;
    const target = this.resolveSafePath(storageKey);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes, { flag: 'wx' });
    return { storageKey };
  }

  async get(storageKey: string): Promise<Buffer> {
    const target = this.resolveSafePath(storageKey);
    return readFile(target);
  }

  async delete(storageKey: string): Promise<void> {
    const target = this.resolveSafePath(storageKey);
    try {
      await unlink(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
}

let cachedAdapter: StorageAdapter | undefined;

export function getStorageAdapter(): StorageAdapter {
  cachedAdapter ??= new LocalPrivateStorageAdapter(getEnv().STORAGE_PATH);
  return cachedAdapter;
}
