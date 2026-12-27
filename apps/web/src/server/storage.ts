import { createReadStream, existsSync } from 'node:fs';
import { access, constants, mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { newUuidV7 } from '@toolcare/domain';
import { getEnv } from './env';

/**
 * Private file storage adapter (FILE_STORAGE_DESIGN.md §1, §3, AC-CRT-04).
 * Uses sharded random UUIDv7 storage keys outside the web root; original filenames are NEVER used
 * in filesystem paths. Supports streaming downloads for large PDFs and images.
 */

export interface StorageAdapter {
  put(extension: 'pdf' | 'jpg' | 'png', bytes: Buffer, now?: Date): Promise<{ storageKey: string }>;
  get(storageKey: string): Promise<Buffer>;
  getStream?(
    storageKey: string,
  ): Promise<{ stream: ReadableStream<Uint8Array>; sizeBytes: number }>;
  delete(storageKey: string): Promise<void>;
}

const STORAGE_KEY_PATTERN = /^\d{4}\/\d{2}\/[0-9a-f-]{36}\.(pdf|jpg|png)$/;

export function isValidStorageKey(key: string): boolean {
  return STORAGE_KEY_PATTERN.test(key) && !key.includes('..');
}

/** Walks up from `startDir` looking for the monorepo root (`pnpm-workspace.yaml`). */
export function findWorkspaceRoot(startDir: string = process.cwd()): string {
  let current = path.resolve(/*turbopackIgnore: true*/ startDir);
  while (true) {
    if (existsSync(path.join(current, 'pnpm-workspace.yaml'))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) return path.resolve(/*turbopackIgnore: true*/ startDir);
    current = parent;
  }
}

/**
 * Resolves STORAGE_PATH consistently regardless of whether the process runs from the repository
 * root (scripts, backup-restore) or from `apps/web` (Next.js server), and rejects paths inside
 * the public web root (`apps/web/public`).
 */
export function resolveStorageRoot(configuredPath: string, cwd: string = process.cwd()): string {
  const workspaceRoot = findWorkspaceRoot(cwd);
  const resolved = path.isAbsolute(configuredPath)
    ? path.resolve(configuredPath)
    : path.resolve(workspaceRoot, configuredPath);
  const publicWebRoot = path.resolve(workspaceRoot, 'apps', 'web', 'public');
  if (resolved === publicWebRoot || resolved.startsWith(`${publicWebRoot}${path.sep}`)) {
    throw new Error('STORAGE_PATH must be outside the public web root.');
  }
  return resolved;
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

  async getStream(
    storageKey: string,
  ): Promise<{ stream: ReadableStream<Uint8Array>; sizeBytes: number }> {
    const target = this.resolveSafePath(storageKey);
    const info = await stat(target);
    const nodeStream = createReadStream(target);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return { stream: webStream, sizeBytes: info.size };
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

export async function verifyStorageWritable(): Promise<boolean> {
  try {
    const root = resolveStorageRoot(getEnv().STORAGE_PATH);
    await mkdir(root, { recursive: true });
    await access(root, constants.W_OK | constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

let cachedAdapter: StorageAdapter | undefined;

export function getStorageAdapter(): StorageAdapter {
  cachedAdapter ??= new LocalPrivateStorageAdapter(resolveStorageRoot(getEnv().STORAGE_PATH));
  return cachedAdapter;
}
