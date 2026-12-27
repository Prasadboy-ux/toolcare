import type { PrismaClient } from '@toolcare/db';
import { normalizeClientIp } from './audit';

/**
 * Rate limits & brute-force / credential-stuffing protections (API_SPECIFICATION.md §15):
 * - Login: 5 attempts per account per 15 min; 20 per IP per 15 min; >=10 distinct targets per IP (credential stuffing).
 * - Password reset request: 3 per account per hour; IP-bounded burst limit.
 * - MFA & step-up re-authentication: 5 per user per 15 min and 15 per IP per 15 min.
 * - General authenticated API: 300 requests per minute per user; privileged admin mutations: 30/min.
 */

export const LOGIN_ACCOUNT_LIMIT = 5;
export const LOGIN_IP_LIMIT = 20;
export const LOGIN_WINDOW_MINUTES = 15;
export const CREDENTIAL_STUFFING_DISTINCT_ACCOUNTS_LIMIT = 10;
export const PASSWORD_RESET_ACCOUNT_LIMIT = 3;
export const PASSWORD_RESET_IP_LIMIT = 15;
export const PASSWORD_RESET_WINDOW_MINUTES = 60;
export const MFA_USER_ATTEMPT_LIMIT = 5;
export const MFA_IP_ATTEMPT_LIMIT = 15;
export const MFA_WINDOW_MS = 15 * 60_000;
export const REAUTH_USER_ATTEMPT_LIMIT = 5;
export const REAUTH_WINDOW_MS = 15 * 60_000;
export const GENERAL_API_LIMIT_PER_MIN = 300;
export const PRIVILEGED_ADMIN_LIMIT_PER_MIN = 30;

export async function isCredentialStuffingIp(
  db: PrismaClient,
  ipAddress: string | null,
  now: Date = new Date(),
): Promise<boolean> {
  const ip = normalizeClientIp(ipAddress);
  if (!ip) return false;
  const since = new Date(now.getTime() - LOGIN_WINDOW_MINUTES * 60_000);
  const distinctTargets = await db.loginAttempt.findMany({
    where: {
      ipAddress: ip,
      succeeded: false,
      attemptedAt: { gte: since },
    },
    distinct: ['usernameOrEmail'],
    select: { usernameOrEmail: true },
    take: CREDENTIAL_STUFFING_DISTINCT_ACCOUNTS_LIMIT,
  });
  return distinctTargets.length >= CREDENTIAL_STUFFING_DISTINCT_ACCOUNTS_LIMIT;
}

export async function isLoginRateLimited(
  db: PrismaClient,
  identifier: string,
  ipAddress: string | null,
  now: Date = new Date(),
): Promise<boolean> {
  const since = new Date(now.getTime() - LOGIN_WINDOW_MINUTES * 60_000);
  const accountFailures = await db.loginAttempt.count({
    where: {
      usernameOrEmail: identifier.toLowerCase(),
      succeeded: false,
      attemptedAt: { gte: since },
    },
  });
  if (accountFailures >= LOGIN_ACCOUNT_LIMIT) return true;

  const ip = normalizeClientIp(ipAddress);
  if (ip) {
    const ipFailures = await db.loginAttempt.count({
      where: {
        ipAddress: ip,
        succeeded: false,
        attemptedAt: { gte: since },
      },
    });
    if (ipFailures >= LOGIN_IP_LIMIT) return true;
  }
  return false;
}

export async function recordLoginAttempt(
  db: PrismaClient,
  identifier: string,
  ipAddress: string | null,
  succeeded: boolean,
  now: Date = new Date(),
): Promise<void> {
  await db.loginAttempt.create({
    data: {
      usernameOrEmail: identifier.toLowerCase().slice(0, 255),
      ipAddress: normalizeClientIp(ipAddress),
      succeeded,
      attemptedAt: now,
    },
  });
}

// Memory-bounded sliding windows for high-frequency endpoints with stale entry pruning.
const MAX_BUCKETS = 10_000;
interface WindowBucket {
  timestamps: number[];
  windowMs: number;
  lastSeenMs: number;
}
const buckets = new Map<string, WindowBucket>();
let pruneCounter = 0;
let lastPruneMs = 0;

function pruneStaleBuckets(nowMs: number): void {
  for (const [bucketKey, bucket] of buckets.entries()) {
    const cutoff = nowMs - bucket.windowMs;
    const active = bucket.timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      buckets.delete(bucketKey);
    } else {
      bucket.timestamps = active;
    }
  }
  while (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

export function checkSlidingWindowLimit(
  key: string,
  limit: number,
  windowMs: number,
  nowMs: number = Date.now(),
): boolean {
  pruneCounter += 1;
  if (pruneCounter >= 250 || buckets.size >= MAX_BUCKETS || nowMs - lastPruneMs >= 30_000) {
    pruneCounter = 0;
    lastPruneMs = nowMs;
    pruneStaleBuckets(nowMs);
  }

  const cutoff = nowMs - windowMs;
  const entry = buckets.get(key);
  const existing = (entry?.timestamps ?? []).filter((ts) => ts > cutoff);
  if (existing.length >= limit) {
    buckets.set(key, { timestamps: existing, windowMs, lastSeenMs: nowMs });
    return false;
  }
  existing.push(nowMs);
  buckets.set(key, { timestamps: existing, windowMs, lastSeenMs: nowMs });
  return true;
}

/** Computes progressive delay cooldown in seconds after repeated failures without permanent DoS. */
export function progressiveCooldownSeconds(failureCount: number): number {
  if (failureCount <= 1) return 0;
  return Math.min(60, 2 ** Math.min(6, failureCount - 1));
}

export function clearRateLimitBuckets(prefix?: string): void {
  if (!prefix) {
    buckets.clear();
    pruneCounter = 0;
    lastPruneMs = 0;
    return;
  }
  for (const key of buckets.keys()) {
    if (key.startsWith(prefix)) buckets.delete(key);
  }
}

export function getRateLimitBucketCount(): number {
  return buckets.size;
}
