import { expect, it } from 'vitest';
import { createClock } from './clock';

it('gives the date in Jamaica, not in London', () => {
  expect(createClock(undefined, () => Date.UTC(2027, 0, 1, 4, 59)).today()).toBe('2026-12-31');
  expect(createClock(undefined, () => Date.UTC(2027, 0, 1, 5, 0)).today()).toBe('2027-01-01');
});

it('can start at a set moment and still move forward', () => {
  let real = 1_000_000;
  const clock = createClock('2026-12-24T00:00:00Z', () => real);
  expect(clock.today()).toBe('2026-12-23');
  real += 60_000;
  expect(clock.now()).toBe('2026-12-24T00:01:00.000Z');
});
