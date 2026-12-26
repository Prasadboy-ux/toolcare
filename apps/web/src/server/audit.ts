import type { Prisma } from '@toolcare/db';

/**
 * Transactional audit logger (AUDIT_LOG_DESIGN.md §4–§5, §8, AC-AUD-01, AC-AUD-02).
 * Always accepts a Prisma transaction client so the audit row commits or rolls back atomically
 * with the change it describes. Sensitive keys are stripped/redacted before persistence.
 */

const BLOCKED_KEY_PATTERN =
  /password|hash|token|session|secret|mfa|totp|recovery|cookie|authorization|apikey|certificatecontent|filecontent/i;

export function sanitizeAuditValue(value: unknown): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditValue(item));
  }
  if (typeof value === 'object') {
    const out: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      out[key] = BLOCKED_KEY_PATTERN.test(key) ? '[REDACTED]' : sanitizeAuditValue(entry);
    }
    return out;
  }
  return String(value);
}

export interface AuditEntry {
  readonly actorUserId: string | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId?: string | null;
  readonly ipAddress?: string | null;
  readonly requestId?: string | null;
  readonly summary?: Record<string, unknown> | null;
}

export type AuditTxClient = Pick<Prisma.TransactionClient, 'auditLog'>;

const IPV4_OR_IPV6 = /^[0-9a-fA-F:.]{2,45}$/;

export function normalizeClientIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const first = raw.split(',')[0]?.trim() ?? '';
  return IPV4_OR_IPV6.test(first) ? first : null;
}

export async function writeAuditLog(tx: AuditTxClient, entry: AuditEntry): Promise<void> {
  const ip = normalizeClientIp(entry.ipAddress);
  const summary = entry.summary ? sanitizeAuditValue(entry.summary) : undefined;
  await tx.auditLog.create({
    data: {
      actorUserId: entry.actorUserId,
      action: entry.action.slice(0, 80),
      entityType: entry.entityType.slice(0, 80),
      entityId: entry.entityId ? entry.entityId.slice(0, 64) : null,
      ipAddress: ip,
      requestId: entry.requestId ? entry.requestId.slice(0, 64) : null,
      ...(summary !== undefined && summary !== null ? { summary } : {}),
    },
  });
}

export function clientIpFromHeaders(headers: Headers): string | null {
  return normalizeClientIp(headers.get('x-forwarded-for') ?? headers.get('x-real-ip'));
}
