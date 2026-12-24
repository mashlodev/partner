import { weekday } from '../core/dates';
import { isFormerName } from '../core/detailEvents';
import type { Instant, PlainDate } from '../core/types';

/** "J$10,000", or "J$10,000.50" when there are cents to show. */
export function formatMoney(minor: number, { cents = false } = {}): string {
  const dollars = String(Math.floor(minor / 100)).replace(/\B(?=(\d{3})+$)/g, ',');
  const part = minor % 100;
  return `J$${dollars}${cents || part > 0 ? `.${String(part).padStart(2, '0')}` : ''}`;
}

/** First letters of the first and last names, or the first two letters of a single name. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const [first = ''] = words;
  const last = words.length > 1 ? (words.at(-1) ?? '') : '';
  return (last ? first.charAt(0) + last.charAt(0) : first.slice(0, 2)).toUpperCase();
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type DateStyle =
  /** "December" */
  | 'month'
  /** "Dec" */
  | 'short-month'
  /** "Dec 2026" */
  | 'month-year'
  /** "28 Dec" */
  | 'day-month'
  /** "Mon 28 Dec" */
  | 'day'
  /** "Mon 28 Dec 2026" */
  | 'full'
  /** "28 Dec 2026" */
  | 'date';

export function formatDate(date: PlainDate, style: DateStyle = 'date'): string {
  const [year = '', month = '', day = ''] = date.split('-');
  const name = MONTHS[Number(month) - 1] ?? '';
  const short = name.slice(0, 3);
  const dayMonth = `${String(Number(day))} ${short}`;
  const weekdayName = () => DAYS[weekday(date)] ?? '';
  switch (style) {
    case 'month':
      return name;
    case 'short-month':
      return short;
    case 'month-year':
      return `${short} ${year}`;
    case 'day-month':
      return dayMonth;
    case 'day':
      return `${weekdayName()} ${dayMonth}`;
    case 'full':
      return `${weekdayName()} ${dayMonth} ${year}`;
    case 'date':
      return `${dayMonth} ${year}`;
  }
}

/** Hours and minutes in Jamaica, which is always five hours behind UTC: "7:42 pm". */
export function formatTime(instant: Instant): string {
  const hour = jamaicaHour(instant);
  return `${String(hour % 12 || 12)}:${instant.slice(14, 16)} ${hour < 12 ? 'am' : 'pm'}`;
}

export const jamaicaHour = (instant: Instant): number => (Number(instant.slice(11, 13)) + 19) % 24;

/** "28th" */
export function ordinal(n: number): string {
  const ending = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${String(n)}${ending}`;
}

/** "½ hand", "1 hand", "1½ hands" */
export function formatHands(halves: number): string {
  const whole = Math.floor(halves / 2);
  const number = `${whole > 0 || halves === 0 ? String(whole) : ''}${halves % 2 ? '½' : ''}`;
  return `${number} ${halves > 0 && halves <= 2 ? 'hand' : 'hands'}`;
}

export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${String(n)} ${n === 1 ? one : many}`;

/** Reads "10,000", "J$10,000.50" or "10000" as cents. null if it isn't an amount. */
export function parseMoney(text: string): number | null {
  const match = /^(?:J?\$)?(\d+)(?:\.(\d{1,2}))?$/.exec(text.replace(/[\s,]/g, '').toUpperCase());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}

/** "Devon" for Devon Edwards. "Former member 5" stays whole, because its first word names nobody. */
export const firstName = (name: string): string =>
  isFormerName(name) ? name : (name.trim().split(/\s+/)[0] ?? '');
