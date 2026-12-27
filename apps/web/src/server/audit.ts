import { isIP } from 'node:net';
import type { Prisma } from '@toolcare/db';
import { getEnv } from './env';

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

function cleanIpCandidate(raw: string): string | null {
  let trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    const v4Candidate = trimmed.slice(7);
    if (isIP(v4Candidate) === 4) {
      trimmed = v4Candidate;
    }
  }
  return isIP(trimmed) !== 0 ? trimmed.slice(0, 45) : null;
}

export function normalizeClientIp(
  raw: string | null | undefined,
  options: { readonly trustedHops?: number } = {},
): string | null {
  if (!raw) return null;
  const parts = raw
    .split(',')
    .map((segment) => cleanIpCandidate(segment))
    .filter((segment): segment is string => segment !== null);
  if (parts.length === 0) return null;
  // Walk backwards from trusted reverse-proxy boundary to block leftmost XFF spoofing.
  const hops = Math.max(1, options.trustedHops ?? 1);
  const index = Math.max(0, parts.length - hops);
  return parts[index] ?? null;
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

/**
 * Extracts client IP strictly according to `TRUST_PROXY` and `TRUSTED_PROXY_HOPS`.
 * When `TRUST_PROXY` is false, forwarded headers are ignored to prevent client spoofing.
 */
export function clientIpFromHeaders(
  headers: Headers,
  overrideConfig?: { readonly trustProxy?: boolean; readonly trustedHops?: number },
): string | null {
  const env = overrideConfig === undefined ? getEnv() : null;
  const trustProxy = overrideConfig?.trustProxy ?? env?.TRUST_PROXY ?? false;
  if (!trustProxy) return null;
  const trustedHops = overrideConfig?.trustedHops ?? env?.TRUSTED_PROXY_HOPS ?? 1;
  return normalizeClientIp(headers.get('x-forwarded-for') ?? headers.get('x-real-ip'), {
    trustedHops,
  });
}
