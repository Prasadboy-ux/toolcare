import { describe, expect, it } from 'vitest';
import { clientIpFromHeaders, normalizeClientIp } from './audit';
import {
  checkSlidingWindowLimit,
  clearRateLimitBuckets,
  getRateLimitBucketCount,
  progressiveCooldownSeconds,
} from './rate-limit';

describe('rate limiting & proxy IP extraction', () => {
  it('enforces window limits and recovers after expiration', () => {
    clearRateLimitBuckets();
    expect(checkSlidingWindowLimit('u1', 2, 1000, 100)).toBe(true);
    expect(checkSlidingWindowLimit('u1', 2, 1000, 200)).toBe(true);
    expect(checkSlidingWindowLimit('u1', 2, 1000, 300)).toBe(false);
    expect(checkSlidingWindowLimit('u1', 2, 1000, 1200)).toBe(true);
  });

  it('bounds memory and prunes expired sliding-window keys', () => {
    clearRateLimitBuckets();
    for (let i = 0; i < 300; i++) {
      expect(checkSlidingWindowLimit(`expired-${i}`, 5, 1000, 100)).toBe(true);
    }
    expect(getRateLimitBucketCount()).toBeLessThanOrEqual(300);
    // Advance past TTL and sweep interval
    expect(checkSlidingWindowLimit('fresh', 5, 1000, 40_000)).toBe(true);
    expect(getRateLimitBucketCount()).toBe(1);
  });

  it('computes bounded progressive cooldown without permanent lockouts', () => {
    expect(progressiveCooldownSeconds(0)).toBe(0);
    expect(progressiveCooldownSeconds(1)).toBe(0);
    expect(progressiveCooldownSeconds(2)).toBe(2);
    expect(progressiveCooldownSeconds(4)).toBe(8);
    expect(progressiveCooldownSeconds(20)).toBe(60);
  });

  it('extracts rightmost trusted proxy hops and blocks XFF when proxy trust is disabled', () => {
    const headers = new Headers({
      'x-forwarded-for': '203.0.113.9, 198.51.100.42, 10.0.0.5',
    });
    expect(clientIpFromHeaders(headers, { trustProxy: false })).toBeNull();
    expect(clientIpFromHeaders(headers, { trustProxy: true, trustedHops: 1 })).toBe('10.0.0.5');
    expect(clientIpFromHeaders(headers, { trustProxy: true, trustedHops: 2 })).toBe(
      '198.51.100.42',
    );
    expect(normalizeClientIp('::ffff:192.0.2.15')).toBe('192.0.2.15');
    expect(normalizeClientIp('not-an-ip, ::ffff:2001:db8::1')).toBeNull();
  });
});
