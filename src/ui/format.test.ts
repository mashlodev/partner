import { describe, expect, it } from 'vitest';
import { formatMoney, initials } from './format';

describe('formatMoney', () => {
  it.each([
    [1_000_000, 'J$10,000'],
    [12_000_000, 'J$120,000'],
    [500_050, 'J$5,000.50'],
    [5, 'J$0.05'],
    [0, 'J$0'],
    [100_000_000_00, 'J$100,000,000'],
  ])('%i cents is %s', (minor, text) => {
    expect(formatMoney(minor)).toBe(text);
  });
  it('can always show cents', () => {
    expect(formatMoney(1_000_000, { cents: true })).toBe('J$10,000.00');
  });
});

describe('initials', () => {
  it.each([
    ['Kemar Williams', 'KW'],
    ['Sasha-Kay Morgan', 'SM'],
    ['You', 'YO'],
    ['Marcia Ann Brown', 'MB'],
    ['  élise   noel ', 'ÉN'],
    ['', ''],
  ])('%j is %j', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
