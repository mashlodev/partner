import { describe, expect, it } from 'vitest';
import { arrearsMinor, memberStanding, memberStatus, periodSummary, reconcile } from './status';
import { BANKER, TODAY, officeDecember, officeStarted, step } from './testing/officePartner';

const december = officeDecember();

describe('the sample board on 23 December', () => {
  it('matches the sample board totals', () => {
    expect(periodSummary(december, 4, TODAY)).toEqual({
      potMinor: 12_000_000,
      confirmedMinor: 8_000_000,
      pendingMinor: 1_500_000,
      unpaidMinor: 2_500_000,
      counts: { paid: 8, pending: 2, due: 3, late: 0, default: 0, none: 0 },
    });
  });
  it.each([
    ['kemar', 'paid'],
    ['pearl', 'paid'],
    ['andre', 'pending'],
    ['tashana', 'pending'],
    ['odane', 'due'],
    ['you', 'due'],
    ['rushane', 'due'],
  ])('%s is %s for December', (id, status) => {
    expect(memberStatus(december, id, 4, TODAY)).toBe(status);
  });
  it('shows Rushane as late, because he still owes November', () => {
    expect(memberStanding(december, 'rushane', TODAY)).toBe('late');
    expect(arrearsMinor(december, 'rushane', TODAY)).toBe(1_000_000);
    expect(memberStanding(december, 'you', TODAY)).toBe('due');
    expect(arrearsMinor(december, 'you', TODAY)).toBe(0);
  });
});

describe('memberStatus', () => {
  it('turns late the day after grace ends, not on its last day', () => {
    expect(memberStatus(december, 'you', 4, '2026-12-31')).toBe('due');
    expect(memberStatus(december, 'you', 4, '2027-01-01')).toBe('late');
  });
  it('is not hidden by a part payment', () => {
    const s = step(december, BANKER, {
      type: 'record-throw',
      memberId: 'you',
      period: 4,
      amountMinor: 1,
      method: 'cash',
      paidOn: TODAY,
    });
    expect(memberStatus(s, 'you', 4, '2027-01-01')).toBe('late');
  });
  it('is default when the banker marks it, until it is paid', () => {
    const s = step(december, BANKER, {
      type: 'mark-default',
      memberId: 'rushane',
      reason: 'Not answering',
    });
    expect(memberStatus(s, 'rushane', 3, TODAY)).toBe('default');
    expect(memberStatus(s, 'rushane', 2, TODAY)).toBe('paid');
  });
  it('is default past the threshold, when the banker set one', () => {
    const strict = { ...december, terms: { ...december.terms, defaultAfterDays: 21 } };
    expect(memberStatus(strict, 'rushane', 3, '2026-12-22')).toBe('late');
    expect(memberStatus(strict, 'rushane', 3, '2026-12-23')).toBe('default');
  });
  it('is none for an exempt last drawer and for someone who is not in the partner', () => {
    const s = officeStarted({ lastDrawerExempt: true });
    expect(memberStatus(s, 'sasha', 12, '2027-08-28')).toBe('none');
    expect(memberStatus(s, 'sasha', 11, '2027-08-28')).toBe('late');
    expect(memberStatus(s, 'nobody', 1, TODAY)).toBe('none');
  });
});

describe('reconcile', () => {
  it('passes on the sample, with no money held for periods 1 to 3', () => {
    expect(reconcile(december)).toEqual({ ok: true, heldMinor: 8_000_000, problems: [] });
  });
  it('catches a draw that paid more than was collected', () => {
    const d = december.draws[0]!;
    const broken = {
      ...december,
      draws: [{ ...d, grossMinor: d.grossMinor + 1 }, ...december.draws.slice(1)],
    };
    expect(reconcile(broken).ok).toBe(false);
    expect(reconcile(broken).problems[0]).toContain('period 1');
  });
  it('catches throws that are more than the pot', () => {
    const extra = { ...december.throws[0]!, id: 'forged' };
    expect(reconcile({ ...december, throws: [...december.throws, extra] }).ok).toBe(false);
  });
  it('catches a fee and payouts that do not add up, or fall below zero', () => {
    const [first, ...rest] = december.draws;
    const payouts = [{ memberId: 'kemar', amountMinor: 13_000_000 }];
    const off = { ...december, draws: [{ ...first!, payouts }, ...rest] };
    expect(reconcile(off).problems).toContain(
      'period 1: the fee and payouts do not add up to the draw',
    );
    const negative = {
      ...december,
      draws: [{ ...first!, feeMinor: -1_000_000, payouts }, ...rest],
    };
    expect(reconcile(negative).problems).toEqual(['period 1: a payment is below zero']);
  });
});

it('someone who is not in the partner owes nothing', () => {
  expect(arrearsMinor(december, 'nobody', TODAY)).toBe(0);
  expect(memberStanding(december, 'nobody', TODAY)).toBe('none');
});
