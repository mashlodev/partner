import { currentPeriod, daysPastGrace, graceIn, periodDates } from '../../core/dates';
import { findMember, hasDrawn, liveThrows } from '../../core/ledger';
import { arrearsMinor, memberStatus } from '../../core/status';
import type { Partner, PlainDate } from '../../core/types';
import type { ChipStatus } from '../atoms';
import { formatDate, plural } from '../format';
import {
  chipFor,
  leftToThrow,
  myDraw,
  nextThrow,
  periodMonth,
  positionsOf,
  thrownSoFar,
} from './partner';

export interface ThrowHistoryRow {
  readonly period: number;
  readonly month: string;
  readonly text: string;
  readonly status: ChipStatus;
  /** A confirmed throw that can still be reversed. */
  readonly throwId?: string | undefined;
  /** The latest throw for that month, whose receipt can be opened. */
  readonly receiptId?: string | undefined;
}

/** Whether someone else can take over a member's slot, and why not. */
export type Replaceable = 'yes' | 'has-drawn' | 'all-paid' | 'is-banker';

export interface MemberView {
  readonly id: string;
  readonly name: string;
  readonly halves: number;
  readonly owedMinor: number;
  readonly owedFor: string;
  readonly leftMinor: number;
  readonly headline: string;
  readonly status: ChipStatus;
  readonly slot: string;
  readonly onTime: string;
  readonly paidInMinor: number;
  readonly replaceable: Replaceable;
  readonly replaceFrom: string;
  readonly isDefaulted: boolean;
  readonly history: readonly ThrowHistoryRow[];
}

const monthList = (months: readonly string[]) =>
  months.length < 2
    ? (months[0] ?? '')
    : `${months.slice(0, -1).join(', ')} and ${months.at(-1) ?? ''}`;

export function memberView(partner: Partner, id: string, today: PlainDate): MemberView | null {
  const member = findMember(partner, id);
  if (!member || member.status === 'requested') return null;
  const { terms } = partner;
  const now = currentPeriod(terms, today);
  const live = liveThrows(partner).filter((t) => t.memberId === id);
  const periods = Array.from({ length: now }, (_, i) => now - i);
  const statusIn = (period: number) => memberStatus(partner, id, period, today);
  const isLate = (period: number) => ['late', 'default'].includes(statusIn(period));

  const history = periods.flatMap((period): ThrowHistoryRow[] => {
    const status = chipFor(statusIn(period));
    if (!status) return [];
    const { dueDate } = periodDates(terms, period);
    const last = live.findLast((t) => t.period === period);
    const paidOn = last && formatDate(last.paidOn, 'day-month');
    const text =
      last && status === 'paid'
        ? `Thrown ${paidOn ?? ''} · confirmed`
        : last && status === 'pending'
          ? `Thrown ${paidOn ?? ''} · waiting for the banker`
          : isLate(period)
            ? `Not thrown · was due ${formatDate(dueDate, 'day')}`
            : `Due ${formatDate(dueDate, 'day')}`;
    return [
      {
        period,
        month: periodMonth(terms, period),
        text,
        status,
        receiptId: last?.id,
        throwId: hasDrawn(partner, period)
          ? undefined
          : live.findLast((t) => t.period === period && t.status === 'confirmed')?.id,
      },
    ];
  });

  // A hand counts as on time if it was thrown by the end of its grace period.
  const closed = periods.filter(
    (p) =>
      statusIn(p) !== 'none' &&
      (statusIn(p) === 'paid' ||
        daysPastGrace(periodDates(terms, p).dueDate, graceIn(terms, p), today) > 0),
  );
  const onTime = closed.filter((p) => {
    const throws = live.filter((t) => t.period === p);
    const { dueDate } = periodDates(terms, p);
    return (
      leftToThrow(partner, member, p) === 0 &&
      throws.every((t) => daysPastGrace(dueDate, graceIn(terms, p), t.paidOn) === 0)
    );
  });

  const owedMinor = arrearsMinor(partner, id, today);
  const latePeriods = periods.filter(isLate).reverse();
  const next = nextThrow(partner, id, today);
  const draw = myDraw(partner, id);
  const mine = positionsOf(partner, id);
  const drawn = mine.some((position) => hasDrawn(partner, position));
  const daysLate = Math.max(
    0,
    ...latePeriods.map((p) =>
      daysPastGrace(periodDates(terms, p).dueDate, graceIn(terms, p), today),
    ),
  );
  const drawText = drawn ? 'has already drawn' : 'hasn’t drawn yet';
  // Matches replace-member: this month if it's still open, otherwise the next one.
  const from = Math.max(member.fromPeriod, live.some((t) => t.period === now) ? now + 1 : now);

  return {
    id,
    name: member.name,
    halves: member.halves,
    owedMinor,
    owedFor: monthList(latePeriods.map((p) => periodMonth(terms, p))),
    leftMinor: next?.amountMinor ?? 0,
    headline:
      owedMinor > 0
        ? `${plural(daysLate, 'day')} past grace · ${drawText}`
        : `${next ? next.dueText : 'Nothing to throw right now'} · ${drawText}`,
    status: next?.status ?? chipFor(statusIn(now)) ?? 'paid',
    slot: draw
      ? `${mine.map((p) => String(p).padStart(2, '0')).join(', ')} · ${formatDate(draw.drawDate, 'month-year')}`
      : 'None',
    onTime: `${String(onTime.length)} of ${String(closed.length)}`,
    paidInMinor: thrownSoFar(partner, id).minor,
    replaceable: member.isBanker
      ? 'is-banker'
      : drawn
        ? 'has-drawn'
        : from > terms.nHands
          ? 'all-paid'
          : 'yes',
    replaceFrom: from <= terms.nHands ? periodMonth(terms, from) : '',
    isDefaulted: member.status === 'defaulted',
    history,
  };
}
