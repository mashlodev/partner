import * as fc from 'fast-check';
import type { Fee } from '../types';

export const anyDate = fc
  .date({
    min: new Date('2020-01-01T00:00:00Z'),
    max: new Date('2060-12-31T00:00:00Z'),
    noInvalidDate: true,
  })
  .map((d) => d.toISOString().slice(0, 10));

/** Even, so half a hand is a whole number of cents. */
export const anyHand = fc.integer({ min: 1, max: 500_000_000 }).map((n) => n * 2);

export const anyFee: fc.Arbitrary<Fee> = fc.oneof(
  fc.constant<Fee>({ kind: 'none' }),
  fc.constant<Fee>({ kind: 'first-draw' }),
  fc.constant<Fee>({ kind: 'keep-hand' }),
  fc
    .integer({ min: 1, max: 1_000_000 })
    .map((amountMinor): Fee => ({ kind: 'fixed', amountMinor })),
  fc.integer({ min: 1, max: 9_999 }).map((basisPoints): Fee => ({ kind: 'percent', basisPoints })),
);
