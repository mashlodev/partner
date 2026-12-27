import type { Instant, MonthDays, PlainDate, Terms } from './types';

interface YearMonthDay {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

type Calendar = Pick<Terms, 'startDate' | 'dueDay' | 'drawDay' | 'earlier'>;

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeap(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function parseDate(text: string): YearMonthDay | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

function read(date: PlainDate): YearMonthDay {
  const parsed = parseDate(date);
  if (!parsed) throw new RangeError(`Not a date: ${date}`);
  return parsed;
}

const write = (year: number, month: number, day: number): PlainDate =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** The given day in a month counted from year 0, or that month's last day if it is shorter. */
function dayInMonth(monthIndex: number, day: number): PlainDate {
  const year = Math.floor(monthIndex / 12);
  const month = monthIndex - year * 12 + 1;
  return write(year, month, Math.min(day, daysInMonth(year, month)));
}

const monthIndexOf = ({ year, month }: YearMonthDay) => year * 12 + month - 1;

export function addMonthsClamped(date: PlainDate, months: number): PlainDate {
  const from = read(date);
  return dayInMonth(monthIndexOf(from) + months, from.day);
}

/**
 * Days since 1 March of year 0. Counting years from March puts the leap day last,
 * so month lengths follow one formula: (153m + 2) / 5.
 */
function toDayNumber({ year, month, day }: YearMonthDay): number {
  const y = month > 2 ? year : year - 1;
  const m = month > 2 ? month - 3 : month + 9;
  const leapDays = Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400);
  return y * 365 + leapDays + Math.floor((153 * m + 2) / 5) + day - 1;
}

export function daysBetween(from: PlainDate, to: PlainDate): number {
  return toDayNumber(read(to)) - toDayNumber(read(from));
}

/** 0 is Sunday. 1 January 2023 was one. */
export const weekday = (date: PlainDate): number => ((daysBetween('2023-01-01', date) % 7) + 7) % 7;

export function addDays(date: PlainDate, days: number): PlainDate {
  let { year, month, day } = read(date);
  day += days;
  while (day < 1) {
    [year, month] = month === 1 ? [year - 1, 12] : [year, month - 1];
    day += daysInMonth(year, month);
  }
  while (day > daysInMonth(year, month)) {
    day -= daysInMonth(year, month);
    [year, month] = month === 12 ? [year + 1, 1] : [year, month + 1];
  }
  return write(year, month, day);
}

/** The days a period runs on, which may be from before the banker changed them. */
export const daysIn = <T extends Pick<Terms, 'earlier'>>(terms: T, period: number) =>
  terms.earlier?.find(({ through }) => period <= through) ?? terms;

export const graceIn = (terms: MonthDays & Pick<Terms, 'earlier'>, period: number): number =>
  daysIn(terms, period).graceDays;

/**
 * Period 1 draws on the first draw day on or after the start date. Each throw is due on the last
 * due day on or before its draw. Both use the month's last day when the month is too short.
 */
export function periodDates(
  terms: Calendar,
  period: number,
): { readonly dueDate: PlainDate; readonly drawDate: PlainDate } {
  const startMonth = monthIndexOf(read(terms.startDate));
  const { dueDay, drawDay } = daysIn(terms, period);
  // Always from the first draw day, so a later change can't shift every month along.
  const skip = dayInMonth(startMonth, daysIn(terms, 1).drawDay) < terms.startDate ? 1 : 0;
  const drawMonth = startMonth + skip + period - 1;
  const drawDate = dayInMonth(drawMonth, drawDay);
  const sameMonth = dayInMonth(drawMonth, dueDay);
  const dueDate = sameMonth <= drawDate ? sameMonth : dayInMonth(drawMonth - 1, dueDay);
  return { dueDate, drawDate };
}

/** The period whose draw is next. Draw day itself still belongs to that period. */
export function currentPeriod(terms: Calendar & Pick<Terms, 'nHands'>, today: PlainDate): number {
  let period = 1;
  while (period < terms.nHands && periodDates(terms, period).drawDate < today) period++;
  return period;
}

/** 0 up to and including the last day of grace. */
export function daysPastGrace(dueDate: PlainDate, graceDays: number, today: PlainDate): number {
  return Math.max(0, daysBetween(dueDate, today) - graceDays);
}

export function isPastGrace(dueDate: PlainDate, graceDays: number, today: PlainDate): boolean {
  return daysPastGrace(dueDate, graceDays, today) > 0;
}

/** Jamaica is UTC−5 all year, with no daylight saving. */
export function jamaicaDate(now: Instant): PlainDate {
  const date = now.slice(0, 10);
  return Number(now.slice(11, 13)) < 5 ? addDays(date, -1) : date;
}
