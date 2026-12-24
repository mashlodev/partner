import { jamaicaDate } from '../core/dates';
import type { Instant, PlainDate } from '../core/types';

export interface Clock {
  readonly now: () => Instant;
  readonly today: () => PlainDate;
}

/** The real time, or a clock that starts at a set moment and runs on from there. */
export function createClock(startAt?: Instant, realNow: () => number = Date.now): Clock {
  const offset = startAt === undefined ? 0 : Date.parse(startAt) - realNow();
  const now = () => new Date(realNow() + offset).toISOString();
  return { now, today: () => jamaicaDate(now()) };
}
