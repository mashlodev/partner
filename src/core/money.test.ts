import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { feeOn, netDraw, potMinor, slotPayouts, throwDue } from './money';
import { anyFee, anyHand } from './testing/arbitraries';
import type { Fee } from './types';

const HAND = 1_000_000; // J$10,000
const terms = (fee: Fee, lastDrawerExempt = false) => ({
  handMinor: HAND,
  nHands: 12,
  fee,
  lastDrawerExempt,
});
const whole = [{ memberId: 'a', halves: 2 }];
const shared = [
  { memberId: 'a', halves: 1 },
  { memberId: 'b', halves: 1 },
];

describe('throwDue', () => {
  it('is J$5,000 for a half hand, and scales for 1, 1½ and 2 hands', () => {
    expect([1, 2, 3, 4].map((h) => throwDue(HAND, h))).toEqual([
      500_000, 1_000_000, 1_500_000, 2_000_000,
    ]);
  });
  it('is nothing for a banker who holds no hands', () => {
    expect(throwDue(HAND, 0)).toBe(0);
  });
});

describe('potMinor', () => {
  it('is hand × hands', () => {
    expect(potMinor(terms({ kind: 'none' }), 4)).toBe(12_000_000);
  });
  it('is one hand smaller in the last period only, when the last drawer is exempt', () => {
    const t = terms({ kind: 'none' }, true);
    expect(potMinor(t, 11)).toBe(12_000_000);
    expect(potMinor(t, 12)).toBe(11_000_000);
  });
});

describe('feeOn', () => {
  const POT = 12_000_000;
  it.each<[string, Fee, number]>([
    ['no fee', { kind: 'none' }, 0],
    ['first draw is in place of a fee', { kind: 'first-draw' }, 0],
    ['J$1,000 fixed', { kind: 'fixed', amountMinor: 100_000 }, 100_000],
    ['2% of J$120,000 is J$2,400', { kind: 'percent', basisPoints: 200 }, 240_000],
    ['keep one hand', { kind: 'keep-hand' }, HAND],
  ])('%s', (_, fee, expected) => {
    expect(feeOn(terms(fee), POT)).toBe(expected);
    expect(netDraw(terms(fee), POT)).toBe(POT - expected);
  });
  it('rounds a percentage half up to the cent', () => {
    const half = terms({ kind: 'percent', basisPoints: 5_000 });
    expect(feeOn(half, 1)).toBe(1); // 0.5
    expect(feeOn(terms({ kind: 'percent', basisPoints: 4_999 }), 1)).toBe(0);
    expect(feeOn(half, 3)).toBe(2); // 1.5
  });
  it('never takes more than was collected', () => {
    expect(feeOn(terms({ kind: 'fixed', amountMinor: 100_000 }), 40_000)).toBe(40_000);
    expect(feeOn(terms({ kind: 'keep-hand' }), 0)).toBe(0);
  });
});

describe('slotPayouts', () => {
  it('gives one owner everything and splits a shared slot in half', () => {
    expect(slotPayouts(12_000_000, whole)).toEqual([{ memberId: 'a', amountMinor: 12_000_000 }]);
    expect(slotPayouts(12_000_000, shared).map((p) => p.amountMinor)).toEqual([
      6_000_000, 6_000_000,
    ]);
  });
  it('gives the odd cent to the first owner', () => {
    expect(slotPayouts(101, shared).map((p) => p.amountMinor)).toEqual([51, 50]);
  });
});

describe('money laws', () => {
  it('payouts + fee = pot, in whole cents, with nothing negative', async () => {
    await fc.assert(
      fc.property(
        anyHand,
        fc.integer({ min: 2, max: 100 }),
        anyFee,
        fc.boolean(),
        (handMinor, nHands, fee, split) => {
          const t = { handMinor, nHands, fee, lastDrawerExempt: false };
          const pot = potMinor(t, 1);
          const payouts = slotPayouts(netDraw(t, pot), split ? shared : whole).map(
            (p) => p.amountMinor,
          );
          expect(payouts.reduce((a, b) => a + b, 0) + feeOn(t, pot)).toBe(pot);
          expect(payouts.every((p) => Number.isSafeInteger(p) && p >= 0)).toBe(true);
        },
      ),
    );
  });
  it('collecting more never lowers the fee or any payout, so a top-up is never negative', async () => {
    const amount = fc.integer({ min: 0, max: 100_000_000_000 });
    await fc.assert(
      fc.property(anyFee, amount, amount, (fee, x, y) => {
        const [less, more] = x < y ? [x, y] : [y, x];
        const t = terms(fee);
        expect(feeOn(t, more)).toBeGreaterThanOrEqual(feeOn(t, less));
        const before = slotPayouts(netDraw(t, less), shared);
        slotPayouts(netDraw(t, more), shared).forEach((p, i) => {
          expect(p.amountMinor).toBeGreaterThanOrEqual(before[i]!.amountMinor);
        });
      }),
    );
  });
});
