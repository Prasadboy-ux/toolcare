import { newUuidV7 } from '@toolcare/domain';
import type { PrismaClient } from '@toolcare/db';
import {
  assertEquipmentScope,
  equipmentScopeWhere,
  scopeFromActor,
  type ActorAccessScope,
} from './authorization';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import { getEnv } from './env';
import { validateCertificateUpload } from './file-validation';
import { getLogger } from './logger';
import type { AuditActor } from './master-data-service';
import { AppError } from './route-guard';
import { getStorageAdapter, type StorageAdapter } from './storage';

/**
 * Certificates service (FILE_STORAGE_DESIGN.md, AC-CRT-01..05, AC-CAL-06, C-07).
 * - Uploading a certificate NEVER changes equipment status or calibration results.
 * - Physical files are stored under sharded random UUIDv7 keys outside the web root.
 * - Deletion is logical only (`deleted_at`); physical files remain retained per policy.
 */

export interface CertificateDto {
  readonly id: string;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly equipmentId: string | null;
  readonly equipmentCode: string | null;
  readonly uploadedByName: string;
  readonly uploadedAt: string;
  readonly deletedAt: string | null;
}

export async function listCertificates(
  params: { equipmentId?: string; includeWithdrawn?: boolean; scope?: ActorAccessScope } = {},
  db: PrismaClient = getDb(),
): Promise<CertificateDto[]> {
  if (params.equipmentId && params.scope?.kind === 'DEPARTMENT') {
    const eq = await db.equipment.findFirst({
      where: { id: params.equipmentId, deletedAt: null },
      select: { departmentId: true, ownerUserId: true, custodianUserId: true },
    });
    if (eq) assertEquipmentScope(params.scope, eq);
  }
  const eqScope = equipmentScopeWhere(params.scope);
  const rows = await db.certificate.findMany({
    where: {
      ...(params.includeWithdrawn ? {} : { deletedAt: null }),
      ...(params.equipmentId ? { equipmentId: params.equipmentId } : {}),
      ...(eqScope && !params.equipmentId
        ? {
            OR: [
              { equipmentId: null, uploadedByUserId: params.scope!.actorId },
              { equipment: { deletedAt: null, ...eqScope } },
            ],
          }
        : {}),
    },
    include: {
      equipment: { select: { equipmentCode: true } },
      uploadedBy: { select: { fullName: true } },
    },
    orderBy: { uploadedAt: 'desc' },
    take: 200,
  });
  return rows.map((r) => ({
    id: r.id,
    originalFilename: r.originalFilename,
    mimeType: r.mimeType,
    sizeBytes: Number(r.sizeBytes),
    sha256: r.sha256,
    equipmentId: r.equipmentId,
    equipmentCode: r.equipment?.equipmentCode ?? null,
    uploadedByName: r.uploadedBy.fullName,
    uploadedAt: r.uploadedAt.toISOString(),
    deletedAt: r.deletedAt?.toISOString() ?? null,
  }));
}

export async function uploadCertificate(
  actor: AuditActor,
  input: {
    rawFilename: string;
    bytes: Buffer;
    declaredMimeType?: string | null;
    equipmentId?: string | null;
  },
  options: { db?: PrismaClient; storage?: StorageAdapter; maxBytes?: number } = {},
): Promise<{ certificate: CertificateDto; duplicateSha256Warning: boolean }> {
  const db = options.db ?? getDb();
  const storage = options.storage ?? getStorageAdapter();
  const maxBytes = options.maxBytes ?? getEnv().UPLOAD_MAX_BYTES;

  const validated = validateCertificateUpload({
    rawFilename: input.rawFilename,
    bytes: input.bytes,
    maxBytes,
    declaredMimeType: input.declaredMimeType,
  });
  if (!validated.ok) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'file', issue: validated.reason }]);
  }

  if (input.equipmentId) {
    const eq = await db.equipment.findFirst({
      where: { id: input.equipmentId, deletedAt: null },
      select: { id: true, departmentId: true, ownerUserId: true, custodianUserId: true },
    });
    if (!eq) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'equipmentId', issue: 'not_found' }]);
    }
    assertEquipmentScope(scopeFromActor(actor), eq);
  }

  const existingSameHash = await db.certificate.findFirst({
    where: { sha256: validated.value.sha256, deletedAt: null },
    select: { id: true },
  });

  // Store file outside web root using random UUIDv7 key (never original filename).
  const { storageKey } = await storage.put(validated.value.extension, input.bytes);

  try {
    const row = await db.$transaction(async (tx) => {
      const id = newUuidV7();
      const created = await tx.certificate.create({
        data: {
          id,
          originalFilename: validated.value.originalFilename,
          storageKey,
          mimeType: validated.value.mimeType,
          sizeBytes: BigInt(validated.value.sizeBytes),
          sha256: validated.value.sha256,
          equipmentId: input.equipmentId ?? null,
          uploadedByUserId: actor.id,
        },
        include: {
          equipment: { select: { equipmentCode: true } },
          uploadedBy: { select: { fullName: true } },
        },
      });
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'CERTIFICATE_UPLOADED',
        entityType: 'certificate',
        entityId: id,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
        summary: {
          originalFilename: created.originalFilename,
          mimeType: created.mimeType,
          sizeBytes: validated.value.sizeBytes,
          sha256: created.sha256,
          equipmentId: created.equipmentId,
        },
      });
      return created;
    });

    return {
      certificate: {
        id: row.id,
        originalFilename: row.originalFilename,
        mimeType: row.mimeType,
        sizeBytes: Number(row.sizeBytes),
        sha256: row.sha256,
        equipmentId: row.equipmentId,
        equipmentCode: row.equipment?.equipmentCode ?? null,
        uploadedByName: row.uploadedBy.fullName,
        uploadedAt: row.uploadedAt.toISOString(),
        deletedAt: null,
      },
      duplicateSha256Warning: Boolean(existingSameHash),
    };
  } catch (error) {
    // Clean up orphaned file if the database transaction fails.
    await storage.delete(storageKey);
    throw error;
  }
}

export async function downloadCertificate(
  actor: AuditActor,
  id: string,
  options: { db?: PrismaClient; storage?: StorageAdapter } = {},
): Promise<{ originalFilename: string; mimeType: string; bytes: Buffer }> {
  const db = options.db ?? getDb();
  const storage = options.storage ?? getStorageAdapter();

  const row = await db.certificate.findFirst({
    where: { id, deletedAt: null },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!row) throw new AppError('NOT_FOUND');
  const actorScope = scopeFromActor(actor);
  if (row.equipment) {
    assertEquipmentScope(actorScope, row.equipment);
  } else if (actorScope?.kind === 'DEPARTMENT' && row.uploadedByUserId !== actorScope.actorId) {
    throw new AppError('FORBIDDEN', [
      { field: 'certificate', issue: 'cross_department_access_denied' },
    ]);
  }

  let bytes: Buffer;
  try {
    bytes = await storage.get(row.storageKey);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      getLogger().warn(
        { certificateId: row.id, requestId: actor.requestId },
        'certificate file missing from private storage',
      );
      throw new AppError('NOT_FOUND');
    }
    throw error;
  }
  await db.$transaction(async (tx) => {
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CERTIFICATE_DOWNLOADED',
      entityType: 'certificate',
      entityId: row.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { originalFilename: row.originalFilename },
    });
  });

  return { originalFilename: row.originalFilename, mimeType: row.mimeType, bytes };
}

export async function downloadCertificateStream(
  actor: AuditActor,
  id: string,
  options: { db?: PrismaClient; storage?: StorageAdapter } = {},
): Promise<{
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  stream: ReadableStream<Uint8Array>;
}> {
  const db = options.db ?? getDb();
  const storage = options.storage ?? getStorageAdapter();

  const row = await db.certificate.findFirst({
    where: { id, deletedAt: null },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!row) throw new AppError('NOT_FOUND');
  const actorScope = scopeFromActor(actor);
  if (row.equipment) {
    assertEquipmentScope(actorScope, row.equipment);
  } else if (actorScope?.kind === 'DEPARTMENT' && row.uploadedByUserId !== actorScope.actorId) {
    throw new AppError('FORBIDDEN', [
      { field: 'certificate', issue: 'cross_department_access_denied' },
    ]);
  }

  let stream: ReadableStream<Uint8Array>;
  let sizeBytes = Number(row.sizeBytes);
  try {
    if (storage.getStream) {
      const opened = await storage.getStream(row.storageKey);
      stream = opened.stream;
      sizeBytes = opened.sizeBytes;
    } else {
      const bytes = await storage.get(row.storageKey);
      sizeBytes = bytes.byteLength;
      stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(bytes));
          controller.close();
        },
      });
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      getLogger().warn(
        { certificateId: row.id, requestId: actor.requestId },
        'certificate file missing from private storage',
      );
      throw new AppError('NOT_FOUND');
    }
    throw error;
  }

  await db.$transaction(async (tx) => {
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CERTIFICATE_DOWNLOADED',
      entityType: 'certificate',
      entityId: row.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { originalFilename: row.originalFilename, sha256: row.sha256 },
    });
  });

  return { originalFilename: row.originalFilename, mimeType: row.mimeType, sizeBytes, stream };
}

/** Logical delete only (FILE_STORAGE_DESIGN.md §4): physical file stays on disk per retention. */
export async function withdrawCertificate(
  actor: AuditActor,
  id: string,
  db: PrismaClient = getDb(),
): Promise<void> {
  const row = await db.certificate.findFirst({
    where: { id, deletedAt: null },
    include: {
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
    },
  });
  if (!row) throw new AppError('NOT_FOUND');
  const actorScope = scopeFromActor(actor);
  if (row.equipment) {
    assertEquipmentScope(actorScope, row.equipment);
  } else if (actorScope?.kind === 'DEPARTMENT' && row.uploadedByUserId !== actorScope.actorId) {
    throw new AppError('FORBIDDEN', [
      { field: 'certificate', issue: 'cross_department_access_denied' },
    ]);
  }

  await db.$transaction(async (tx) => {
    await tx.certificate.update({ where: { id }, data: { deletedAt: new Date() } });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CERTIFICATE_WITHDRAWN',
      entityType: 'certificate',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { originalFilename: row.originalFilename, storageKey: row.storageKey },
    });
  });
}
