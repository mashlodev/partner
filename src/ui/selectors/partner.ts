import { canDeleteName, isFormerName } from '../../core/detailEvents';
import { addDays, currentPeriod, daysBetween, graceIn, periodDates } from '../../core/dates';
import {
  dueMinor,
  findMember,
  hasDrawn,
  liveDraws,
  liveThrows,
  sum,
  throwsOf,
} from '../../core/ledger';
import { feeOn } from '../../core/money';
import { schedule } from '../../core/setup';
import {
  type ThrowStatus,
  arrearsMinor,
  memberStanding,
  memberStatus,
  periodSummary,
} from '../../core/status';
import type { Fee, Member, Partner, PayMethod, PlainDate, Terms } from '../../core/types';
import type { Board } from '../../shell/dataPort';
import type { ChipStatus } from '../atoms';
import { firstName, formatDate, formatHands, formatMoney, ordinal, plural } from '../format';

export const METHODS: readonly { readonly value: PayMethod; readonly label: string }[] = [
  { value: 'bank', label: 'Bank transfer' },
  { value: 'lynk', label: 'Lynk' },
  { value: 'cash', label: 'Cash' },
  { value: 'other', label: 'Other' },
];
export const methodName = (method: PayMethod): string =>
  METHODS.find((m) => m.value === method)?.label ?? '';

export const bankerOf = (partner: Partner): Member | undefined =>
  partner.members.find((m) => m.isBanker);
export const bankerFirstName = (partner: Partner): string =>
  firstName(bankerOf(partner)?.name ?? 'Your banker');

/** The person using this phone. */
export const viewerOf = ({ viewer, partner }: Board): Member | undefined =>
  viewer.role === 'member' ? findMember(partner, viewer.memberId) : bankerOf(partner);

export function nameFor(board: Board, memberId: string): string {
  if (viewerOf(board)?.id === memberId) return 'You';
  return findMember(board.partner, memberId)?.name ?? 'Someone who has left';
}

/** "Tashana Reid + Odane Grant" for a shared slot. */
export const slotNames = (board: Board, position: number): string =>
  (board.partner.slots[position - 1]?.shares ?? [])
    .map((share) => nameFor(board, share.memberId))
    .join(' + ');

export const positionsOf = (partner: Partner, memberId: string): number[] =>
  partner.slots.filter((s) => s.shares.some((x) => x.memberId === memberId)).map((s) => s.position);

export const chipFor = (status: ThrowStatus): ChipStatus | undefined =>
  status === 'none' ? undefined : status;

export interface Progress {
  readonly period: number;
  readonly total: number;
  /** Months already finished. */
  readonly done: number;
  readonly month: string;
  readonly text: string;
  readonly left: string;
}

export function progressOf({ terms }: Partner, today: PlainDate): Progress {
  const period = currentPeriod(terms, today);
  const month = formatDate(periodDates(terms, period).drawDate, 'month');
  return {
    period,
    total: terms.nHands,
    done: period - 1,
    month,
    text: `Period ${String(period)} of ${String(terms.nHands)}`,
    left: `${String(terms.nHands - period)} to go`,
  };
}

export const periodMonth = (terms: Terms, period: number): string =>
  formatDate(periodDates(terms, period).drawDate, 'month');

/** "Sep 2026 – Aug 2027" */
export function runsText(terms: Terms): string {
  const first = periodDates(terms, 1).drawDate;
  const last = periodDates(terms, terms.nHands).drawDate;
  const from =
    first.slice(0, 4) === last.slice(0, 4)
      ? formatDate(first, 'short-month')
      : formatDate(first, 'month-year');
  return `${from} – ${formatDate(last, 'month-year')}`;
}

/** What a member still has to throw in one period, after everything they've already sent in. */
export function leftToThrow(partner: Partner, member: Member, period: number): number {
  const thrown = throwsOf(partner, member.id, period);
  return dueMinor(partner, member, period) - sum(thrown.map((t) => t.amountMinor));
}

export interface NextThrow {
  readonly period: number;
  readonly amountMinor: number;
  readonly halves: number;
  readonly dueDate: PlainDate;
  readonly daysLeft: number;
  readonly status: ChipStatus;
  readonly month: string;
  /** "Due Mon 28 Dec · 5 days left" */
  readonly dueText: string;
}

function dueText(dueDate: PlainDate, daysLeft: number): string {
  const day = formatDate(dueDate, 'day');
  if (daysLeft > 0) return `Due ${day} · ${plural(daysLeft, 'day')} left`;
  return daysLeft === 0 ? `Due today, ${day}` : `Was due ${day} · ${plural(-daysLeft, 'day')} ago`;
}

/** The oldest hand a member still has to throw, or null when they're up to date. */
export function nextThrow(partner: Partner, memberId: string, today: PlainDate): NextThrow | null {
  const member = findMember(partner, memberId);
  if (!member || (partner.status !== 'active' && partner.status !== 'completed')) return null;
  const now = currentPeriod(partner.terms, today);
  for (let period = 1; period <= now; period++) {
    const amountMinor = leftToThrow(partner, member, period);
    if (amountMinor <= 0) continue;
    const { dueDate } = periodDates(partner.terms, period);
    const daysLeft = daysBetween(today, dueDate);
    return {
      period,
      amountMinor,
      halves: member.halves,
      dueDate,
      daysLeft,
      status: chipFor(memberStatus(partner, memberId, period, today)) ?? 'due',
      month: periodMonth(partner.terms, period),
      dueText: dueText(dueDate, daysLeft),
    };
  }
  return null;
}

export interface MyDraw {
  readonly position: number;
  readonly drawDate: PlainDate;
  readonly amountMinor: number;
  readonly hasDrawn: boolean;
}

/** What a member gets from a slot: what they were paid once it has drawn, or the plan until then. */
function drawAmount(partner: Partner, period: number, memberId: string, planned: number): number {
  const paid = liveDraws(partner, period).flatMap((draw) =>
    draw.payouts.filter((p) => p.memberId === memberId).map((p) => p.amountMinor),
  );
  return paid.length > 0 ? sum(paid) : planned;
}

export function drawsOf(partner: Partner, memberId: string): MyDraw[] {
  return schedule(partner).flatMap(({ period, drawDate, payouts }) => {
    const mine = payouts.find((p) => p.memberId === memberId);
    return mine
      ? [
          {
            position: period,
            drawDate,
            amountMinor: drawAmount(partner, period, memberId, mine.amountMinor),
            hasDrawn: hasDrawn(partner, period),
          },
        ]
      : [];
  });
}

/** The next draw a member has coming, or their last one if they've had them all. */
export function myDraw(partner: Partner, memberId: string): MyDraw | undefined {
  const draws = drawsOf(partner, memberId);
  return draws.find((d) => !d.hasDrawn) ?? draws.at(-1);
}

export function thrownSoFar(
  partner: Partner,
  memberId: string,
): { readonly minor: number; readonly months: number } {
  const confirmed = liveThrows(partner).filter(
    (t) => t.memberId === memberId && t.status === 'confirmed',
  );
  return {
    minor: sum(confirmed.map((t) => t.amountMinor)),
    months: new Set(confirmed.map((t) => t.period)).size,
  };
}

export interface ScheduleItem {
  readonly position: number;
  readonly names: string;
  readonly meta: string;
  readonly amount: string;
  /** "Wed 30 Dec" */
  readonly day: string;
  readonly state: 'Drawn' | 'Next' | 'Your draw' | 'Upcoming';
  readonly isMine: boolean;
  readonly month: string;
}

export function scheduleItems(board: Board, today: PlainDate): ScheduleItem[] {
  const { partner } = board;
  const now = currentPeriod(partner.terms, today);
  const me = viewerOf(board)?.id;
  return schedule(partner).map(({ period, drawDate, payouts }) => {
    const [first] = payouts;
    const isMine = payouts.some((p) => p.memberId === me);
    const isShared = payouts.length > 1;
    const drawn = hasDrawn(partner, period);
    return {
      position: period,
      names: slotNames(board, period) || 'Open slot',
      meta: `${formatDate(drawDate, 'month-year')} · ${isShared ? 'shared slot, ½ + ½' : formatDate(drawDate, 'day')}`,
      day: formatDate(drawDate, 'day'),
      amount: first
        ? `${formatMoney(drawAmount(partner, period, first.memberId, first.amountMinor))}${isShared ? ' each' : ''}`
        : 'Not filled',
      state: drawn ? 'Drawn' : isMine ? 'Your draw' : period === now ? 'Next' : 'Upcoming',
      isMine,
      month: formatDate(drawDate, 'short-month'),
    };
  });
}

/** What the detail screen lists: this month's draw, the one after, and the viewer's own. */
export function scheduleHighlights(items: readonly ScheduleItem[]): readonly ScheduleItem[] {
  const next = items.findIndex((item) => item.state !== 'Drawn');
  const from = next === -1 ? Math.max(0, items.length - 2) : next;
  return items.filter((item, i) => (i >= from && i < from + 2) || item.isMine);
}

export function feeText(fee: Fee): string {
  switch (fee.kind) {
    case 'none':
      return 'None';
    case 'first-draw':
      return 'First draw';
    case 'fixed':
      return `${formatMoney(fee.amountMinor)} per draw`;
    case 'percent':
      return `${String(fee.basisPoints / 100)}% of each draw`;
    case 'keep-hand':
      return 'One hand per draw';
  }
}

export const DRAW_METHODS = {
  banker: 'Banker assigns',
  request: 'Members request',
  ballot: 'Ballot',
  mixed: 'Mixed',
} as const;

/** The terms a member accepts (FR-04), as label and value. New days say when they begin. */
export function termsRows(
  terms: Terms,
  today?: PlainDate,
): readonly { label: string; value: string }[] {
  const last = terms.earlier?.at(-1);
  const isComing = last && today !== undefined && last.through >= currentPeriod(terms, today);
  const from = isComing ? `, from ${periodMonth(terms, last.through + 1)}` : '';
  return [
    { label: 'Hand amount', value: formatMoney(terms.handMinor) },
    { label: 'Runs', value: `${runsText(terms)} · monthly` },
    {
      label: 'Throw due',
      value: `${ordinal(terms.dueDay)} · ${plural(terms.graceDays, 'day')} grace${from}`,
    },
    { label: 'Draw day', value: `${ordinal(terms.drawDay)} of each month${from}` },
    { label: 'Draw order', value: DRAW_METHODS[terms.drawMethod] },
    { label: 'Banker’s fee', value: feeText(terms.fee) },
  ];
}

/** Everyone who still has a hand in this partner. */
export const currentMembers = (partner: Partner): readonly Member[] =>
  partner.members.filter((m) => m.status !== 'replaced' && m.status !== 'requested');

export interface PotView {
  readonly potMinor: number;
  readonly pot: string;
  readonly confirmed: string;
  readonly confirmedMinor: number;
  readonly parts: readonly {
    readonly key: 'paid' | 'pending' | 'unpaid';
    readonly label: string;
    readonly percent: number;
  }[];
  readonly isComplete: boolean;
}

/** "J$80k" in the legend, where there isn't room for the whole amount. */
const shortMoney = (minor: number) =>
  minor >= 100_000 && minor % 10_000 === 0 ? `J$${String(minor / 100_000)}k` : formatMoney(minor);

export const potView = (partner: Partner, period: number, today: PlainDate): PotView =>
  potOf(periodSummary(partner, period, today));

function potOf(summary: ReturnType<typeof periodSummary>): PotView {
  const { potMinor, confirmedMinor, pendingMinor, unpaidMinor } = summary;
  const percent = (minor: number) => (potMinor === 0 ? 0 : (minor / potMinor) * 100);
  return {
    potMinor,
    pot: formatMoney(potMinor),
    confirmed: formatMoney(confirmedMinor),
    confirmedMinor,
    parts: [
      {
        key: 'paid',
        label: `Confirmed ${shortMoney(confirmedMinor)}`,
        percent: percent(confirmedMinor),
      },
      {
        key: 'pending',
        label: `To confirm ${shortMoney(pendingMinor)}`,
        percent: percent(pendingMinor),
      },
      {
        key: 'unpaid',
        label: `Not thrown ${shortMoney(unpaidMinor)}`,
        percent: percent(unpaidMinor),
      },
    ],
    isComplete: potMinor > 0 && confirmedMinor === potMinor,
  };
}

export interface BoardRow {
  readonly memberId: string;
  readonly fullName: string;
  readonly name: string;
  readonly meta: string;
  /** For the table, where the date has its own column. */
  readonly detail: string;
  readonly date: string;
  readonly amount: string;
  readonly status: ChipStatus;
  /** The throw waiting for the banker, if there is one. */
  readonly pendingId?: string | undefined;
}

const URGENCY: readonly ChipStatus[] = ['pending', 'default', 'late', 'due', 'paid'];

export function boardRows(board: Board, period: number, today: PlainDate): BoardRow[] {
  const { partner } = board;
  const rows = partner.members.flatMap((member): BoardRow[] => {
    const now = chipFor(memberStatus(partner, member.id, period, today));
    if (!now) return [];
    const throws = throwsOf(partner, member.id, period);
    const last = throws.at(-1);
    // Someone up to date this month can still owe for an earlier one.
    const owed = arrearsMinor(partner, member.id, today);
    const standing = memberStanding(partner, member.id, today);
    const isBehind = owed > 0 && now === 'due' && (standing === 'late' || standing === 'default');
    const oldest = isBehind ? nextThrow(partner, member.id, today) : null;
    const how = oldest
      ? `${oldest.month} still owed`
      : last
        ? `${methodName(last.method)} · ${formatDate(last.paidOn, 'day-month')}`
        : 'not thrown yet';
    return [
      {
        memberId: member.id,
        name: nameFor(board, member.id),
        fullName: member.name,
        meta: `${formatHands(member.halves)} · ${how}`,
        detail: [formatHands(member.halves), last && methodName(last.method)]
          .filter(Boolean)
          .join(' · '),
        date: oldest
          ? `${oldest.month.slice(0, 3)} owed`
          : last
            ? formatDate(last.paidOn, 'day-month')
            : '',
        amount: formatMoney(dueMinor(partner, member, period)),
        status: isBehind ? standing : now,
        pendingId: throws.find((t) => t.status === 'pending')?.id,
      },
    ];
  });
  const rank = (row: BoardRow) => URGENCY.indexOf(row.status);
  return rows.sort((a, b) => rank(a) - rank(b));
}

export const isUnpaid = ({ status }: BoardRow): boolean =>
  status !== 'paid' && status !== 'pending';

export interface BoardStats {
  readonly pot: PotView;
  /** One line for each part of the pot: what it's called, how much, and how many people. */
  readonly lines: readonly {
    readonly key: PotView['parts'][number]['key'];
    readonly label: string;
    readonly amount: string;
    readonly members: string;
  }[];
  readonly waitingNames: string;
  /** "Due Mon 28 Dec · grace to Thu 31 Dec" */
  readonly dueText: string;
  readonly drawText: string;
  readonly drawAmount: string;
  readonly drawer: string;
  readonly drawSlot: string;
}

/**
 * The figures over the board, and beside Home on a wide screen. Pass the rows when they are already
 * worked out: they are most of the work.
 */
export function boardStats(
  board: Board,
  period: number,
  today: PlainDate,
  rows: readonly BoardRow[] = boardRows(board, period, today),
): BoardStats {
  const { partner } = board;
  const summary = periodSummary(partner, period, today);
  const { dueDate, drawDate } = periodDates(partner.terms, period);
  const grace = graceIn(partner.terms, period);
  const waiting = rows.filter((row) => row.status === 'pending').map((row) => firstName(row.name));
  const line = (
    key: BoardStats['lines'][number]['key'],
    label: string,
    minor: number,
    count: number,
  ) => ({ key, label, amount: formatMoney(minor), members: plural(count, 'member') });
  return {
    pot: potOf(summary),
    lines: [
      line('paid', 'Confirmed', summary.confirmedMinor, summary.counts.paid),
      line('pending', 'To confirm', summary.pendingMinor, waiting.length),
      line('unpaid', 'Not thrown yet', summary.unpaidMinor, rows.filter(isUnpaid).length),
    ],
    waitingNames:
      waiting.length > 3
        ? `${waiting.slice(0, 2).join(' · ')} and ${String(waiting.length - 2)} more`
        : waiting.join(' · '),
    dueText: [
      `Due ${formatDate(dueDate, 'day')}`,
      grace > 0 && `grace to ${formatDate(addDays(dueDate, grace), 'day')}`,
    ]
      .filter(Boolean)
      .join(' · '),
    drawText: formatDate(drawDate, 'day'),
    drawAmount: formatMoney(schedule(partner)[period - 1]?.netMinor ?? 0),
    drawer: slotNames(board, period),
    drawSlot: `slot ${String(period).padStart(2, '0')}`,
  };
}

export type BoardFilter = 'all' | 'paid' | 'pending' | 'unpaid';

export function filterRows(
  rows: readonly BoardRow[],
  filter: BoardFilter,
  search: string,
): readonly BoardRow[] {
  const wanted = search.trim().toLowerCase();
  const matches = (row: BoardRow) =>
    filter === 'all' || (filter === 'unpaid' ? isUnpaid(row) : row.status === filter);
  return rows.filter((row) => matches(row) && row.name.toLowerCase().includes(wanted));
}

export interface PayoutView {
  readonly period: number;
  readonly month: string;
  readonly drawDate: PlainDate;
  readonly names: string;
  readonly confirmedCount: string;
  readonly potMinor: number;
  readonly collectedMinor: number;
  /** What would go out now, after the fee and anything already paid. */
  readonly grossMinor: number;
  readonly feeMinor: number;
  readonly netMinor: number;
  readonly isShort: boolean;
  readonly isTopUp: boolean;
}

/** The oldest month with confirmed money that hasn't gone out, or else this month. */
export function payoutView(board: Board, today: PlainDate): PayoutView {
  const { partner } = board;
  const now = currentPeriod(partner.terms, today);
  const paidOut = (period: number) => sum(liveDraws(partner, period).map((d) => d.grossMinor));
  const feePaid = (period: number) => sum(liveDraws(partner, period).map((d) => d.feeMinor));
  const waiting = Array.from({ length: now }, (_, i) => i + 1).find(
    (p) => periodSummary(partner, p, today).confirmedMinor > paidOut(p),
  );
  const period = waiting ?? now;
  const { potMinor, confirmedMinor, counts } = periodSummary(partner, period, today);
  const owing = Object.entries(counts).reduce(
    (n, [status, count]) => (status === 'none' ? n : n + count),
    0,
  );
  const grossMinor = confirmedMinor - paidOut(period);
  const feeMinor = grossMinor > 0 ? feeOn(partner.terms, confirmedMinor) - feePaid(period) : 0;
  return {
    period,
    month: periodMonth(partner.terms, period),
    drawDate: periodDates(partner.terms, period).drawDate,
    names: slotNames(board, period),
    confirmedCount: `${String(counts.paid)} of ${String(owing)}`,
    potMinor,
    collectedMinor: confirmedMinor,
    grossMinor,
    feeMinor,
    netMinor: grossMinor - feeMinor,
    isShort: confirmedMinor < potMinor,
    isTopUp: paidOut(period) > 0,
  };
}

/** What can be deleted about someone now: their name has to stay while others depend on it. */
export const deletionOf = (partner: Partner, member: Member) => ({
  isNameDeleted: isFormerName(member.name),
  canDeleteName: canDeleteName(partner, member),
});
