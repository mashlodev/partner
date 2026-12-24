import { describe, expect, it } from 'vitest';
import { formatDate, formatHands, formatTime, ordinal, parseMoney } from './format';

it.each([
  ['date', '30 Jan 2027'],
  ['full', 'Sat 30 Jan 2027'],
  ['day', 'Sat 30 Jan'],
  ['day-month', '30 Jan'],
  ['month-year', 'Jan 2027'],
  ['month', 'January'],
  ['short-month', 'Jan'],
] as const)('writes a date as %s', (style, text) => {
  expect(formatDate('2027-01-30', style)).toBe(text);
});

it.each([
  ['2026-12-24T00:42:00Z', '7:42 pm'],
  ['2026-12-23T05:00:00Z', '12:00 am'],
  ['2026-12-23T17:05:00.123Z', '12:05 pm'],
  ['2026-12-23T04:59:00Z', '11:59 pm'],
])('writes %s in Jamaican time as %s', (instant, text) => {
  expect(formatTime(instant)).toBe(text);
});

it('writes ordinals', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 28, 30, 31].map(ordinal).join(' ')).toBe(
    '1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 23rd 28th 30th 31st',
  );
});

it('writes hands', () => {
  expect([0, 1, 2, 3, 4].map(formatHands)).toEqual([
    '0 hands',
    '½ hand',
    '1 hand',
    '1½ hands',
    '2 hands',
  ]);
});

describe('parseMoney', () => {
  it.each([
    ['10000', 1_000_000],
    ['J$10,000', 1_000_000],
    ['$ 10 000.5', 1_000_050],
    ['0.05', 5],
  ])('reads %s', (text, minor) => {
    expect(parseMoney(text)).toBe(minor);
  });
  it.each(['', 'ten', '-5', '1.234', '1.2.3', 'J$'])('refuses "%s"', (text) => {
    expect(parseMoney(text)).toBeNull();
  });
});
