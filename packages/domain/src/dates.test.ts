import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TIME_ZONE,
  formatCalendarDate,
  formatDate,
  isIsoDate,
  todayInTimeZone,
} from './dates';

describe('isIsoDate', () => {
  it.each(['2026-12-01', '2028-02-29', '2026-01-31'])('accepts %s', (value) => {
    expect(isIsoDate(value)).toBe(true);
  });

  it.each([
    '2026-02-29',
    '2026-13-01',
    '2026-00-10',
    '2026-04-31',
    '26-12-01',
    '2026-1-1',
    '',
    'abc',
  ])('rejects %s', (value) => {
    expect(isIsoDate(value)).toBe(false);
  });
});

describe('formatCalendarDate', () => {
  it('formats as DD MMM YYYY', () => {
    expect(formatCalendarDate('2026-12-01')).toBe('01 Dec 2026');
    expect(formatCalendarDate('2027-01-31')).toBe('31 Jan 2027');
  });

  it('always uses the three-letter month, including September', () => {
    expect(formatCalendarDate('2026-09-15')).toBe('15 Sep 2026');
  });

  it('throws on an impossible date', () => {
    expect(() => formatCalendarDate('2026-02-30')).toThrow(RangeError);
  });
});

describe('formatDate', () => {
  it('uses Asia/Jakarta by default (UTC+7, no DST)', () => {
    expect(DEFAULT_TIME_ZONE).toBe('Asia/Jakarta');
    // 17:30 UTC on 31 Dec is already 01 Jan in Jakarta.
    expect(formatDate(new Date('2026-12-31T17:30:00Z'))).toBe('01 Jan 2027');
    expect(formatDate(new Date('2026-12-31T16:59:59Z'))).toBe('31 Dec 2026');
  });

  it('respects an explicit time zone', () => {
    expect(formatDate(new Date('2026-12-31T17:30:00Z'), 'UTC')).toBe('31 Dec 2026');
    expect(formatDate(new Date('2026-12-01T03:00:00Z'), 'America/Los_Angeles')).toBe('30 Nov 2026');
  });

  it('throws on an invalid date', () => {
    expect(() => formatDate(new Date('nope'))).toThrow(RangeError);
  });
});

describe('todayInTimeZone', () => {
  it('returns the company-local calendar date, not the UTC date', () => {
    expect(todayInTimeZone(new Date('2026-12-26T18:00:00Z'))).toBe('2026-12-27');
    expect(todayInTimeZone(new Date('2026-12-26T18:00:00Z'), 'UTC')).toBe('2026-12-26');
  });

  it('zero-pads month and day', () => {
    expect(todayInTimeZone(new Date('2026-03-05T05:00:00Z'), 'UTC')).toBe('2026-03-05');
  });

  it('throws on an invalid date', () => {
    expect(() => todayInTimeZone(new Date('nope'))).toThrow(RangeError);
  });
});
