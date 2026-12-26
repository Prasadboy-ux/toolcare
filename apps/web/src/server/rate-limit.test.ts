import { describe, expect, it } from 'vitest';
import { checkSlidingWindowLimit, clearRateLimitBuckets } from './rate-limit';

describe('in-process sliding window rate limiter', () => {
  it('enforces window limits and recovers after expiration', () => {
    clearRateLimitBuckets();
    expect(checkSlidingWindowLimit('u1', 2, 1000, 100)).toBe(true);
    expect(checkSlidingWindowLimit('u1', 2, 1000, 200)).toBe(true);
    expect(checkSlidingWindowLimit('u1', 2, 1000, 300)).toBe(false);
    expect(checkSlidingWindowLimit('u1', 2, 1000, 1200)).toBe(true);
  });
});
