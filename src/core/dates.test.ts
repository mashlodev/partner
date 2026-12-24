import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonthsClamped,
  currentPeriod,
  daysBetween,
  daysInMonth,
  daysPastGrace,
  isPastGrace,
  jamaicaDate,
  parseDate,
  periodDates,
  weekday,
} from './dates';
import { anyDate } from './sample/arbitraries';

const office = { startDate: '2026-09-30', dueDay: 28, drawDay: 30, nHands: 12 };
const office2027 = { ...office, startDate: '2027-01-30' };

describe('parseDate', () => {
  it.each([
    '2026-02-29',
    '2026-13-01',
    '2026-00-10',
    '2026-04-31',
    '2026-1-1',
    '',
    'nope',
    '2026-01-00',
  ])('refuses %j', (text) => {
    expect(parseDate(text)).toBeNull();
  });
  it('accepts 29 February in leap years only', () => {
    expect(parseDate('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
    expect(parseDate('2000-02-29')).not.toBeNull();
    expect(parseDate('2100-02-29')).toBeNull();
  });
});

describe('addMonthsClamped', () => {
  it('falls on 28 February when the month is short', () => {
    expect(addMonthsClamped('2027-01-30', 1)).toBe('2027-02-28');
  });
  it('falls on 29 February in a leap year', () => {
    expect(addMonthsClamped('2028-01-30', 1)).toBe('2028-02-29');
  });
  it('rolls December into January', () => {
    expect(addMonthsClamped('2026-12-30', 1)).toBe('2027-01-30');
  });
  it('goes back across a year', () => {
    expect(addMonthsClamped('2027-01-31', -2)).toBe('2026-11-30');
  });
  it('never passes the end of the month, and lands on the asked month', async () => {
    await fc.assert(
      fc.property(anyDate, fc.integer({ min: 0, max: 200 }), (date, months) => {
        const from = parseDate(date)!;
        const to = parseDate(addMonthsClamped(date, months))!;
        expect(to.day).toBe(Math.min(from.day, daysInMonth(to.year, to.month)));
        expect(to.year * 12 + to.month).toBe(from.year * 12 + from.month + months);
      }),
    );
  });
});

describe('addDays and daysBetween', () => {
  it('crosses month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });
  it('undo each other', async () => {
    await fc.assert(
      fc.property(anyDate, fc.integer({ min: -5000, max: 5000 }), (date, n) => {
        expect(daysBetween(date, addDays(date, n))).toBe(n);
      }),
    );
  });
  it('agree with the platform calendar', async () => {
    await fc.assert(
      fc.property(anyDate, (date) => {
        const platform = new Date(`${date}T00:00:00Z`);
        platform.setUTCDate(platform.getUTCDate() + 1);
        expect(addDays(date, 1)).toBe(platform.toISOString().slice(0, 10));
      }),
    );
  });
});

describe('periodDates', () => {
  it('matches the Office Partner schedule', () => {
    expect(periodDates(office, 1)).toEqual({ dueDate: '2026-09-28', drawDate: '2026-09-30' });
    expect(periodDates(office, 4)).toEqual({ dueDate: '2026-12-28', drawDate: '2026-12-30' });
    expect(periodDates(office, 12)).toEqual({ dueDate: '2027-08-28', drawDate: '2027-08-30' });
  });
  it('uses the last day of a short month, then returns to the 30th', () => {
    expect(periodDates(office2027, 2).drawDate).toBe('2027-02-28');
    expect(periodDates(office2027, 3).drawDate).toBe('2027-03-30');
  });
  it('starts with the first draw day on or after the start date', () => {
    expect(periodDates({ ...office, startDate: '2026-09-30', drawDay: 5 }, 1).drawDate).toBe(
      '2026-10-05',
    );
  });
  it('puts the due date in the month before when the draw comes earlier in the month', () => {
    expect(periodDates({ ...office, drawDay: 5 }, 1)).toEqual({
      dueDate: '2026-09-28',
      drawDate: '2026-10-05',
    });
  });
  it('is never due after the draw, and draws are always in order', async () => {
    const day = fc.integer({ min: 1, max: 31 });
    await fc.assert(
      fc.property(
        anyDate,
        day,
        day,
        fc.integer({ min: 1, max: 100 }),
        (startDate, dueDay, drawDay, i) => {
          const terms = { startDate, dueDay, drawDay };
          const { dueDate, drawDate } = periodDates(terms, i);
          expect(dueDate <= drawDate).toBe(true);
          expect(drawDate >= startDate).toBe(true);
          expect(periodDates(terms, i + 1).drawDate > drawDate).toBe(true);
        },
      ),
    );
  });
});

describe('currentPeriod', () => {
  it.each([
    ['2026-01-01', 1],
    ['2026-09-30', 1],
    ['2026-10-01', 2],
    ['2026-12-23', 4],
    ['2026-12-30', 4],
    ['2026-12-31', 5],
    ['2030-01-01', 12],
  ])('on %s is %i', (today, period) => {
    expect(currentPeriod(office, today)).toBe(period);
  });
});

describe('grace', () => {
  it('is not late on the last day of grace, and is late the day after', () => {
    expect(isPastGrace('2026-12-28', 3, '2026-12-31')).toBe(false);
    expect(isPastGrace('2026-12-28', 3, '2027-01-01')).toBe(true);
  });
  it('counts days past grace: Rushane is 22 days past on 23 December', () => {
    expect(daysPastGrace('2026-11-28', 3, '2026-12-23')).toBe(22);
    expect(daysPastGrace('2026-12-28', 3, '2026-12-23')).toBe(0);
  });
});

describe('jamaicaDate', () => {
  it.each([
    ['2026-12-24T04:59:59Z', '2026-12-23'],
    ['2026-12-24T05:00:00Z', '2026-12-24'],
    ['2027-01-01T00:00:00.000Z', '2026-12-31'],
    ['2026-07-01T04:30:00Z', '2026-06-30'],
  ])('%s is %s in Kingston', (instant, date) => {
    expect(jamaicaDate(instant)).toBe(date);
  });
  it('agrees with the platform time zone data', async () => {
    const kingston = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Jamaica' });
    await fc.assert(
      fc.property(
        fc.date({ min: new Date('2020-01-01'), max: new Date('2060-01-01'), noInvalidDate: true }),
        (d) => {
          expect(jamaicaDate(d.toISOString())).toBe(kingston.format(d));
        },
      ),
    );
  });
});

describe('weekday', () => {
  it.each([
    ['2026-12-28', 1],
    ['2026-12-30', 3],
    ['2027-01-30', 6],
    ['2020-02-29', 6],
    ['2023-01-01', 0],
  ])('%s is day %i of the week', (date, day) => {
    expect(weekday(date)).toBe(day);
  });
});
