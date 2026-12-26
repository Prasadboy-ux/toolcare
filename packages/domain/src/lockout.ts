/**
 * Account throttling and lockout math (AUTHENTICATION_AUTHORIZATION.md section 1.3):
 * - After 5 consecutive failures, lock for 15 minutes.
 * - Each further lockout doubles (15 → 30 → 60 minutes), capped at 1 hour.
 */

export const LOCKOUT_THRESHOLD = 5;
export const BASE_LOCKOUT_MINUTES = 15;
export const MAX_LOCKOUT_MINUTES = 60;

export interface LockoutOutcome {
  readonly failedLoginCount: number;
  readonly lockCount: number;
  readonly lockedUntil: Date | null;
  readonly newlyLocked: boolean;
}

export function computeLockoutAfterFailure(
  previousFailedCount: number,
  previousLockCount: number,
  now: Date,
): LockoutOutcome {
  const failedLoginCount = previousFailedCount + 1;
  if (failedLoginCount >= LOCKOUT_THRESHOLD && failedLoginCount % LOCKOUT_THRESHOLD === 0) {
    const lockCount = previousLockCount + 1;
    const minutes = Math.min(BASE_LOCKOUT_MINUTES * 2 ** (lockCount - 1), MAX_LOCKOUT_MINUTES);
    return {
      failedLoginCount,
      lockCount,
      lockedUntil: new Date(now.getTime() + minutes * 60_000),
      newlyLocked: true,
    };
  }
  return {
    failedLoginCount,
    lockCount: previousLockCount,
    lockedUntil: null,
    newlyLocked: false,
  };
}

export function isAccountLocked(lockedUntil: Date | null, now: Date): boolean {
  return lockedUntil !== null && lockedUntil.getTime() > now.getTime();
}
