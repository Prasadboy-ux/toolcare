import type { PrismaClient } from '@toolcare/db';
import { normalizeClientIp } from './audit';

/**
 * Rate limits (API_SPECIFICATION.md §15):
 * - Login: 5 attempts per account per 15 min; 20 per IP per 15 min (DB-backed via login_attempts).
 * - Password reset request: 3 per account per hour.
 * - General authenticated API: 300 requests per minute per user (sliding window).
 */

export const LOGIN_ACCOUNT_LIMIT = 5;
export const LOGIN_IP_LIMIT = 20;
export const LOGIN_WINDOW_MINUTES = 15;
export const PASSWORD_RESET_ACCOUNT_LIMIT = 3;
export const PASSWORD_RESET_WINDOW_MINUTES = 60;
export const GENERAL_API_LIMIT_PER_MIN = 300;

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

// Lightweight in-process sliding windows for non-login endpoints (single-instance V1 per AD-06).
const buckets = new Map<string, number[]>();

export function checkSlidingWindowLimit(
  key: string,
  limit: number,
  windowMs: number,
  nowMs: number = Date.now(),
): boolean {
  const cutoff = nowMs - windowMs;
  const existing = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);
  if (existing.length >= limit) {
    buckets.set(key, existing);
    return false;
  }
  existing.push(nowMs);
  buckets.set(key, existing);
  return true;
}

export function clearRateLimitBuckets(): void {
  buckets.clear();
}
