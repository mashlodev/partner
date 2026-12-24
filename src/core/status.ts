import { currentPeriod, daysPastGrace, periodDates } from './dates';
import { dueMinor, findMember, liveDraws, liveThrows, sum, totalThrown } from './ledger';
import { potMinor } from './money';
import type { Member, Partner, PlainDate, Throw } from './types';

/** none: this member throws nothing in this period. */
export type ThrowStatus = 'paid' | 'pending' | 'due' | 'late' | 'default' | 'none';

const WORST_FIRST = ['default', 'late', 'due', 'pending', 'paid'] as const;

const thrownBy = (throws: readonly Throw[], memberId: string, period: number) =>
  totalThrown(throws.filter((t) => t.memberId === memberId && t.period === period));

function statusOf(
  state: Partner,
  throws: readonly Throw[],
  member: Member,
  period: number,
  today: PlainDate,
): ThrowStatus {
  const due = dueMinor(state, member, period);
  if (due === 0) return 'none';
  const { confirmedMinor, pendingMinor } = thrownBy(throws, member.id, period);
  if (confirmedMinor >= due) return 'paid';
  if (confirmedMinor + pendingMinor >= due) return 'pending';

  if (member.status === 'defaulted') return 'default';
  const { graceDays, defaultAfterDays } = state.terms;
  const daysLate = daysPastGrace(periodDates(state.terms, period).dueDate, graceDays, today);
  if (daysLate === 0) return 'due';
  return defaultAfterDays !== null && daysLate > defaultAfterDays ? 'default' : 'late';
}

export function memberStatus(
  state: Partner,
  memberId: string,
  period: number,
  today: PlainDate,
): ThrowStatus {
  const member = findMember(state, memberId);
  return member ? statusOf(state, liveThrows(state), member, period, today) : 'none';
}

const periodsSoFar = (state: Partner, today: PlainDate): number[] =>
  Array.from({ length: currentPeriod(state.terms, today) }, (_, i) => i + 1);

/** A member's worst status in any period up to now. */
export function memberStanding(state: Partner, memberId: string, today: PlainDate): ThrowStatus {
  const seen = new Set(
    periodsSoFar(state, today).map((p) => memberStatus(state, memberId, p, today)),
  );
  return WORST_FIRST.find((status) => seen.has(status)) ?? 'none';
}

/** What a member still owes for periods past their grace, not counting throws awaiting the banker. */
export function arrearsMinor(state: Partner, memberId: string, today: PlainDate): number {
  const member = findMember(state, memberId);
  if (!member) return 0;
  const throws = liveThrows(state);
  return sum(
    periodsSoFar(state, today)
      .filter((p) => ['late', 'default'].includes(statusOf(state, throws, member, p, today)))
      .map((p) => {
        const { confirmedMinor, pendingMinor } = thrownBy(throws, memberId, p);
        return dueMinor(state, member, p) - confirmedMinor - pendingMinor;
      }),
  );
}

export interface PeriodSummary {
  readonly potMinor: number;
  readonly confirmedMinor: number;
  readonly pendingMinor: number;
  readonly unpaidMinor: number;
  readonly counts: Readonly<Record<ThrowStatus, number>>;
}

export function periodSummary(state: Partner, period: number, today: PlainDate): PeriodSummary {
  const throws = liveThrows(state).filter((t) => t.period === period);
  const counts = { paid: 0, pending: 0, due: 0, late: 0, default: 0, none: 0 };
  for (const member of state.members) counts[statusOf(state, throws, member, period, today)]++;
  const pot = potMinor(state.terms, period);
  const thrown = totalThrown(throws);
  return {
    potMinor: pot,
    ...thrown,
    unpaidMinor: pot - thrown.confirmedMinor - thrown.pendingMinor,
    counts,
  };
}

export interface Reconciliation {
  readonly ok: boolean;
  /** Confirmed throws not paid out yet: what the banker should be holding. */
  readonly heldMinor: number;
  readonly problems: readonly string[];
}

/**
 * Checks the books from the individual records (NFR-32). For every period:
 * confirmed + pending + unpaid = pot, and confirmed = fee + payouts + held, with nothing below zero.
 */
export function reconcile(state: Partner): Reconciliation {
  const problems: string[] = [];
  const throws = liveThrows(state);
  let heldMinor = 0;

  for (let period = 1; period <= state.terms.nHands; period++) {
    const report = (problem: string) => problems.push(`period ${String(period)}: ${problem}`);
    const inPeriod = throws.filter((t) => t.period === period);
    const { confirmedMinor, pendingMinor } = totalThrown(inPeriod);

    const unpaid = state.members.map((member) => {
      const paid = totalThrown(inPeriod.filter((t) => t.memberId === member.id));
      return dueMinor(state, member, period) - paid.confirmedMinor - paid.pendingMinor;
    });
    if (unpaid.some((amount) => amount < 0)) report('a member threw more than their hand');
    if (confirmedMinor + pendingMinor + sum(unpaid) !== potMinor(state.terms, period))
      report('throws and unpaid hands do not add up to the pot');

    const draws = liveDraws(state, period);
    const paidOut = sum(draws.flatMap((d) => [d.feeMinor, ...d.payouts.map((p) => p.amountMinor)]));
    if (paidOut !== sum(draws.map((d) => d.grossMinor)))
      report('the fee and payouts do not add up to the draw');
    if (paidOut > confirmedMinor) report('more was paid out than was confirmed');
    if (draws.some((d) => d.feeMinor < 0 || d.payouts.some((p) => p.amountMinor < 0)))
      report('a payment is below zero');
    heldMinor += confirmedMinor - paidOut;
  }
  return { ok: problems.length === 0, heldMinor, problems };
}
