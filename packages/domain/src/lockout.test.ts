import { describe, expect, it } from 'vitest';
import { computeLockoutAfterFailure, isAccountLocked } from './lockout';

describe('computeLockoutAfterFailure', () => {
  const now = new Date('2026-12-26T00:00:00Z');

  it('does not lock for failures 1 through 4', () => {
    for (let i = 0; i < 4; i++) {
      const outcome = computeLockoutAfterFailure(i, 0, now);
      expect(outcome.failedLoginCount).toBe(i + 1);
      expect(outcome.lockedUntil).toBeNull();
      expect(outcome.newlyLocked).toBe(false);
    }
  });

  it('locks for 15 minutes on the 5th consecutive failure (AC-AUTH-03)', () => {
    const outcome = computeLockoutAfterFailure(4, 0, now);
    expect(outcome.newlyLocked).toBe(true);
    expect(outcome.lockCount).toBe(1);
    expect(outcome.lockedUntil?.toISOString()).toBe('2026-12-26T00:15:00.000Z');
  });

  it('doubles subsequent lockouts and caps at 60 minutes', () => {
    const second = computeLockoutAfterFailure(9, 1, now);
    expect(second.lockCount).toBe(2);
    expect(second.lockedUntil?.toISOString()).toBe('2026-12-26T00:30:00.000Z');

    const third = computeLockoutAfterFailure(14, 2, now);
    expect(third.lockCount).toBe(3);
    expect(third.lockedUntil?.toISOString()).toBe('2026-12-26T01:00:00.000Z');

    const fourth = computeLockoutAfterFailure(19, 3, now);
    expect(fourth.lockCount).toBe(4);
    expect(fourth.lockedUntil?.toISOString()).toBe('2026-12-26T01:00:00.000Z');
  });
});

describe('isAccountLocked', () => {
  const now = new Date('2026-12-26T00:00:00Z');

  it('treats future lockedUntil as locked and past/equal/null as unlocked', () => {
    expect(isAccountLocked(null, now)).toBe(false);
    expect(isAccountLocked(new Date('2026-12-26T00:00:00Z'), now)).toBe(false);
    expect(isAccountLocked(new Date('2026-12-25T23:59:59Z'), now)).toBe(false);
    expect(isAccountLocked(new Date('2026-12-26T00:00:01Z'), now)).toBe(true);
  });
});
