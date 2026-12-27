import { addMonthsClamped, periodDates } from '../../core/dates';
import { sum } from '../../core/ledger';
import { netDraw, potMinor } from '../../core/money';
import { apply } from '../../core/reducer';
import { schedule, trustedIds, validateSetup, validateTerms } from '../../core/setup';
import type { CoreError, EventBody, Member, Partner, PlainDate, Terms } from '../../core/types';
import type { Board, PartnerPreview } from '../../shell/dataPort';
import { formatDate, formatHands, formatMoney, plural } from '../format';
import { currentMembers, nameFor, runsText, slotNames, viewerOf } from './partner';

/** A new partner before it has a code. Kept on the phone so nothing typed is lost. */
export interface Draft {
  readonly bankerName: string;
  readonly bankerHalves: number;
  readonly terms: Terms;
}

/** The 30th of next month, or its last day. */
const firstDraw = (today: PlainDate) =>
  periodDates(
    { startDate: addMonthsClamped(`${today.slice(0, 7)}-01`, 1), dueDay: 28, drawDay: 30 },
    1,
  ).drawDate;

export const newDraft = (today: PlainDate): Draft => ({
  bankerName: '',
  bankerHalves: 2,
  terms: {
    name: '',
    currency: 'JMD',
    handMinor: 1_000_000,
    nHands: 12,
    startDate: firstDraw(today),
    dueDay: 28,
    drawDay: 30,
    graceDays: 3,
    fee: { kind: 'none' },
    drawMethod: 'banker',
    lockedSlots: 0,
    lastDrawerExempt: false,
    defaultAfterDays: null,
  },
});

export const isDraft = (value: unknown): value is Draft =>
  typeof value === 'object' && value !== null && 'terms' in value && 'bankerHalves' in value;

export function termsProblems(terms: Terms): readonly CoreError[] {
  return validateTerms(terms);
}

/** The pot each member would draw, after the fee, for the summary under the terms. */
export function potPreview(terms: Terms): { readonly minor: number; readonly text: string } {
  const isValid = validateTerms(terms).length === 0;
  return {
    minor: isValid ? netDraw(terms, potMinor(terms, 1)) : 0,
    text: isValid
      ? `${String(terms.nHands)} months · ends ${formatDate(periodDates(terms, terms.nHands).drawDate, 'month-year')}`
      : 'Fix the terms above to see the pot',
  };
}

export interface SetupRow {
  readonly position: number;
  readonly month: string;
  readonly drawDay: string;
  readonly drawFull: string;
  readonly names: string;
  readonly meta: string;
  readonly detail: string;
  readonly memberIds: readonly string[];
  readonly isLocked: boolean;
  readonly isNoApp: boolean;
  /** Has drawn, so it stays where it is. */
  readonly isFixed?: boolean;
  /** Hands still free here, in halves: 2 is open, 1 needs another half. */
  readonly freeHalves: number;
}

function record(member: Member): string {
  if (member.isBanker) return 'banker';
  if (member.partnersCompleted > 0) return `${plural(member.partnersCompleted, 'partner')} done`;
  return member.trustedByBanker ? 'you vouched for them' : 'new here';
}

export function setupRows(board: Board, partner: Partner = board.partner): SetupRow[] {
  const shown = { ...board, partner };
  return schedule(partner).map(({ period, drawDate }): SetupRow => {
    const shares = partner.slots[period - 1]?.shares ?? [];
    const members = shares.flatMap((s) => partner.members.find((m) => m.id === s.memberId) ?? []);
    const [first] = members;
    const freeHalves = 2 - sum(shares.map((s) => s.halves));
    const isShared = members.length > 1;
    const how = first?.isBanker
      ? 'Banker'
      : first?.addedBy === 'request'
        ? 'joined with link'
        : 'added by you';
    const hands = first ? formatHands(first.halves) : '';
    return {
      position: period,
      month: formatDate(drawDate, 'short-month'),
      drawDay: formatDate(drawDate, 'day'),
      drawFull: formatDate(drawDate, 'full'),
      names: slotNames(shown, period) || 'Open slot',
      meta: !first
        ? formatDate(drawDate, 'full')
        : isShared
          ? '½ hand each · shared slot'
          : freeHalves === 1
            ? `${hands} · needs another ½`
            : first.isBanker
              ? `${how} · ${hands}`
              : `${hands} · ${how}`,
      detail: !first
        ? formatDate(drawDate, 'day')
        : `${formatDate(drawDate, 'day')} · ${isShared ? '½ + ½' : record(first)}`,
      memberIds: shares.map((s) => s.memberId),
      isLocked: period <= partner.terms.lockedSlots,
      isNoApp: members.length > 0 && members.every((m) => !m.hasApp),
      freeHalves,
    };
  });
}

export function filledText({ slots, terms }: Partner): {
  readonly text: string;
  readonly filled: number;
} {
  const halves = sum(slots.flatMap((slot) => slot.shares.map((share) => share.halves)));
  const whole = Math.floor(halves / 2);
  return {
    text: `${formatHands(halves).split(' ')[0] ?? ''} of ${plural(terms.nHands, 'hand')} filled`,
    filled: whole,
  };
}

export const joinRequests = (partner: Partner): readonly Member[] =>
  partner.members.filter((m) => m.status === 'requested');

export const requestText = (partner: Partner, member: Member): string =>
  [
    formatHands(member.halves),
    member.preferredPeriod === undefined
      ? 'any month'
      : `would like ${formatDate(periodDates(partner.terms, member.preferredPeriod).drawDate, 'month')}`,
  ].join(' · ');

export interface SlotChoice {
  readonly value: number;
  readonly label: string;
  readonly isLocked: boolean;
}

/** Slots with room, for the list when adding someone. */
export const openSlots = (partner: Partner): readonly SlotChoice[] =>
  schedule(partner).flatMap(({ period, drawDate }) => {
    const free = 2 - sum((partner.slots[period - 1]?.shares ?? []).map((s) => s.halves));
    if (free === 0) return [];
    const half = free === 1 ? ' · ½ open' : '';
    return [
      {
        value: period,
        label: `${String(period)} · ${formatDate(drawDate, 'full')}${half}`,
        isLocked: period <= partner.terms.lockedSlots,
      },
    ];
  });

/** The slot to suggest for someone new: one that isn't kept for trusted members. */
export const suggestedSlot = (partner: Partner): number | undefined => {
  const open = openSlots(partner);
  return (open.find((slot) => !slot.isLocked) ?? open[0])?.value;
};

export const isTrusted = (partner: Partner, memberId: string): boolean =>
  trustedIds(partner.members).has(memberId);

/** Other half hands this member could share a slot with. */
export function halvesToPair(board: Board, memberId: string) {
  const { slots } = board.partner;
  const single = slots.filter((s) => s.shares.length === 1 && s.shares[0]?.halves === 1);
  const mine = single.find((s) => s.shares[0]?.memberId === memberId);
  if (!mine) return null;
  return {
    from: mine.position,
    others: single
      .filter((s) => s !== mine)
      .map((s) => ({ position: s.position, name: nameFor(board, s.shares[0]?.memberId ?? '') })),
  };
}

/** What the partner would look like after some changes that haven't been sent yet. */
export function withChanges(
  partner: Partner,
  changes: readonly EventBody[],
  now: string,
): { readonly partner: Partner } | { readonly error: CoreError } {
  let state = partner;
  for (const [i, change] of changes.entries()) {
    const result = apply(
      state,
      { ...change, id: `unsent-${String(i)}`, by: { role: 'banker' } },
      now,
    );
    if ('error' in result) return result;
    state = result.state;
  }
  return { partner: state };
}

export interface Check {
  readonly title: string;
  readonly text: string;
  readonly isDone: boolean;
}

export interface Review {
  readonly pot: number;
  readonly runs: string;
  readonly checks: readonly Check[];
  readonly problems: readonly CoreError[];
  readonly firstDraw: string;
}

/** Whether a partner is ready to start, and what is missing if it isn't (FR-15). */
export function reviewOf(board: Board): Review {
  const { partner } = board;
  const { terms, slots } = partner;
  const problems = validateSetup(partner);
  const members = currentMembers(partner);
  const accepted = members.filter((m) => m.isBanker || m.termsAcceptedAt !== undefined).length;
  const shared = slots.filter((s) => s.shares.length > 1).length;
  const full = slots.filter((s) => s.shares.length === 1 && s.shares[0]?.halves === 2).length;
  const [first] = schedule(partner);
  const last = periodDates(terms, terms.nHands).drawDate;
  const isFilled = !problems.some((p) => p.code === 'SLOT_OPEN' || p.code === 'HALF_UNPAIRED');
  const isOrdered = !problems.some(
    (p) => p.code === 'SLOT_LOCKED' || p.code === 'BANKER_NOT_FIRST',
  );
  return {
    pot: first?.netMinor ?? 0,
    runs: `${plural(terms.nHands, 'hand')} · Monthly · ${first ? formatDate(first.drawDate, 'day-month') : ''} – ${formatDate(last)}`,
    problems,
    checks: [
      {
        title: filledText(partner).text,
        text: `${plural(full, 'full slot')}${shared > 0 ? ` and ${String(shared)} shared ½ + ½` : ''}`,
        isDone: isFilled,
      },
      {
        title: isOrdered ? 'Draw order set' : 'Draw order needs a change',
        text:
          terms.lockedSlots > 0
            ? `Slots 1–${String(terms.lockedSlots)} are for trusted members`
            : 'Any member can have any slot',
        isDone: isOrdered,
      },
      {
        title: `${String(accepted)} of ${plural(members.length, 'member')} accepted the terms`,
        text:
          accepted === members.length
            ? 'Everyone saw the hand, dates and fee'
            : 'The rest are asked when they first open it',
        isDone: accepted === members.length,
      },
    ],
    firstDraw: first ? `${formatDate(first.drawDate, 'day')} · ${slotNames(board, 1)}` : '',
  };
}

/** What an invite shows before anyone joins. */
export function inviteView(preview: PartnerPreview) {
  const { terms, openPeriods } = preview;
  const net = netDraw(terms, potMinor(terms, 1));
  return {
    summary: `${formatMoney(terms.handMinor)} a hand · ${plural(terms.nHands, 'hand')} · draws ${formatMoney(net)}`,
    runs: `${runsText(terms)} · monthly`,
    months: openPeriods.map((period) => ({
      value: String(period),
      label: formatDate(periodDates(terms, period).drawDate, 'short-month'),
    })),
    starts: formatDate(periodDates(terms, 1).drawDate, 'full'),
    isOpen: preview.status === 'draft',
  };
}

/** What the drawer of one slot would get, before the partner opens. */
export function identityDraw(preview: PartnerPreview, position: number, halves: number) {
  const { terms } = preview;
  const net = netDraw(terms, potMinor(terms, position));
  return {
    date: formatDate(periodDates(terms, position).drawDate, 'full'),
    month: formatDate(periodDates(terms, position).drawDate, 'month-year'),
    amount: formatMoney(halves === 1 ? net / 2 : net),
    hand: formatMoney((terms.handMinor / 2) * halves),
  };
}

/** Whether the viewer still has to accept the terms (FR-04). */
export function mustAcceptTerms(board: Board): boolean {
  const me = viewerOf(board);
  return (
    board.viewer.role === 'member' &&
    me?.status === 'active' &&
    me.termsAcceptedAt === undefined &&
    (board.partner.status === 'draft' || board.partner.status === 'active')
  );
}

/** Slots the viewer could ask to swap with: nobody in them has drawn. */
export function swapChoices(board: Board, mine: number) {
  const { partner } = board;
  const drawn = new Set(partner.draws.map((d) => d.period));
  return schedule(partner)
    .filter(({ period }) => period !== mine && !drawn.has(period))
    .map(({ period, drawDate, payouts }) => {
      const gap = Math.abs(period - mine);
      const move = `you’d draw ${gap === 1 ? 'a month' : `${String(gap)} months`} ${period < mine ? 'earlier' : 'later'}`;
      return {
        value: String(period),
        title: `${slotNames(board, period)} · slot ${String(period).padStart(2, '0')}`,
        description: `${formatDate(drawDate, 'full')} · ${payouts.length > 1 ? 'shared ½ + ½, both must agree' : move}`,
      };
    });
}

export interface SwapView {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  readonly reason: string;
  /** What this viewer can do about it now. */
  readonly action: 'agree' | 'approve' | 'wait';
}

/** Open swap requests this viewer is part of or has to decide. */
export function openSwaps(board: Board): SwapView[] {
  const { partner, viewer } = board;
  const me = viewerOf(board)?.id;
  return partner.swaps.flatMap((swap): SwapView[] => {
    if (swap.status !== 'open') return [];
    const owners = swap.slots.flatMap(
      (p) => partner.slots[p - 1]?.shares.map((share) => share.memberId) ?? [],
    );
    const waiting = owners.filter((id) => !swap.agreedBy.includes(id));
    if (viewer.role === 'member' && !owners.includes(viewer.memberId)) return [];
    const mustAgree = me !== undefined && waiting.includes(me);
    const names = waiting.map((id) => nameFor(board, id)).join(' and ');
    const [mine, theirs] = swap.slots;
    return [
      {
        id: swap.id,
        title: `${nameFor(board, swap.requestedBy)} asked to swap draws`,
        text: `Slot ${String(mine)} ↔ ${String(theirs)} · ${
          mustAgree
            ? 'waiting for you'
            : waiting.length > 0
              ? `waiting for ${names}`
              : viewer.role === 'banker'
                ? 'everyone agreed, waiting for you'
                : 'waiting for the banker'
        }`,
        reason: swap.reason,
        action: mustAgree
          ? 'agree'
          : waiting.length === 0 && viewer.role === 'banker'
            ? 'approve'
            : 'wait',
      },
    ];
  });
}
