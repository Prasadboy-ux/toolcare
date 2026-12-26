/**
 * Date helpers shared by the server and the UI.
 *
 * Rules (TRD section 6, UI_UX_GUIDELINES section 8):
 * - Timestamps are stored in UTC.
 * - Dates are displayed as `DD MMM YYYY` (for example `01 Dec 2026`).
 * - "Today" for due-date logic is the company's local date, not the server's UTC date.
 */

/** Default company time zone (assumption A-04). Overridable through configuration. */
export const DEFAULT_TIME_ZONE = 'Asia/Jakarta';

// Fixed English abbreviations. Intl output varies between ICU versions
// (for example "Sept" vs "Sep"), so the month names are not taken from Intl.
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True when the value is a real calendar date written as `YYYY-MM-DD`. */
export function isIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/** Formats a calendar date (`YYYY-MM-DD`, no time zone) as `DD MMM YYYY`. */
export function formatCalendarDate(value: string): string {
  if (!isIsoDate(value)) {
    throw new RangeError(`Not a valid calendar date: ${value}`);
  }
  const [year, month, day] = value.split('-') as [string, string, string];
  return `${day} ${MONTHS[Number(month) - 1]} ${year}`;
}

function partsInTimeZone(
  instant: Date,
  timeZone: string,
): { year: string; month: number; day: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value])) as Record<
    'year' | 'month' | 'day',
    string
  >;
  return { year: byType.year, month: Number(byType.month), day: byType.day };
}

/** Formats a UTC instant as `DD MMM YYYY` in the given time zone. */
export function formatDate(instant: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError('Invalid Date');
  }
  const { year, month, day } = partsInTimeZone(instant, timeZone);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** The company's local calendar date (`YYYY-MM-DD`) for a UTC instant. */
export function todayInTimeZone(now: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  if (Number.isNaN(now.getTime())) {
    throw new RangeError('Invalid Date');
  }
  const { year, month, day } = partsInTimeZone(now, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${day}`;
}
