import { withNewDays } from '../../core/changeEvents';
import { currentPeriod, periodDates } from '../../core/dates';
import { isFormerName } from '../../core/detailEvents';
import { hasDrawn } from '../../core/ledger';
import { moveInOrder, reorderSlots } from '../../core/slots';
import type { CoreError, Member, MonthDays, Partner, PlainDate } from '../../core/types';
import type { Board } from '../../shell/dataPort';
import { formatDate, formatHands, formatMoney } from '../format';
import { DRAW_METHODS, feeText, periodMonth } from './partner';
import { type SetupRow, setupRows, withChanges } from './setup';

/** The banker can still change the name and the days while the partner is running (BR-10). */
export const canEditTerms = ({ viewer, partner }: Board): boolean =>
  viewer.role === 'banker' && (partner.status === 'active' || partner.status === 'paused');

export const canEditMember = ({ viewer, partner }: Board, member: Member): boolean =>
  viewer.role === 'banker' &&
  partner.status !== 'cancelled' &&
  (member.status === 'active' || member.status === 'defaulted') &&
  !isFormerName(member.name);

export type DaysPreview =
  | { readonly kind: 'same' | 'last-month' }
  | { readonly kind: 'refused'; readonly error: CoreError }
  | { readonly kind: 'changes'; readonly month: string; readonly text: string };

/** What new days would do, in words, before anything is saved. */
export function daysPreview({ terms }: Partner, days: MonthDays, today: PlainDate): DaysPreview {
  const now = currentPeriod(terms, today);
  if (now === terms.nHands) return { kind: 'last-month' };
  const { dueDay, drawDay, graceDays } = days;
  if (dueDay === terms.dueDay && drawDay === terms.drawDay && graceDays === terms.graceDays)
    return { kind: 'same' };
  const changed = withNewDays(terms, { dueDay, drawDay, graceDays }, today);
  if ('error' in changed) return { kind: 'refused', error: changed.error };
  const next = periodDates(changed.terms, now + 1);
  const month = periodMonth(changed.terms, now + 1);
  return {
    kind: 'changes',
    month,
    text: `${month}’s throw is due ${formatDate(next.dueDate, 'day')} and the draw is ${formatDate(next.drawDate, 'day')}. ${periodMonth(terms, now)} stays as it is.`,
  };
}

/** The slot in each place, as it stands: 1, 2, 3 and so on. */
export const orderNow = ({ slots }: Partner): readonly number[] => slots.map((s) => s.position);

const drawnSlots = (partner: Partner): ReadonlySet<number> =>
  new Set(orderNow(partner).filter((position) => hasDrawn(partner, position)));

/** With fewer than two slots left to draw there is nothing to change. */
export const canReorder = (partner: Partner): boolean =>
  partner.slots.length - drawnSlots(partner).size > 1;

/** Changes when a place or a draw does, so an order made for the old places isn't used. */
export const slotsKey = (partner: Partner): string =>
  JSON.stringify([
    partner.slots.map((s) => s.shares.map((share) => share.memberId)),
    [...drawnSlots(partner)],
  ]);

export const isReordered = (order: readonly number[]): boolean =>
  order.some((position, i) => position !== i + 1);

/** The order after one more move, or why it isn't allowed. Null when nothing would move. */
export function tryMove(
  partner: Partner,
  order: readonly number[],
  from: number,
  to: number,
  now: string,
): { readonly order: readonly number[] } | { readonly error: CoreError } | null {
  const next = moveInOrder(order, from, to, drawnSlots(partner));
  if (!next) return null;
  if (!isReordered(next)) return { order: next };
  const result = withChanges(partner, [{ type: 'change-order', order: next, reason: '-' }], now);
  return 'error' in result ? result : { order: next };
}

/** The draw order as it would be, with who has drawn and where the others were. */
export function orderRows(board: Board, order: readonly number[]): readonly SetupRow[] {
  const { partner } = board;
  const reordered = reorderSlots(partner.slots, order);
  if ('error' in reordered) return setupRows(board);
  const drawn = drawnSlots(partner);
  return setupRows(board, { ...partner, slots: reordered.slots }).map((row, i) => {
    const from = order[i] ?? row.position;
    const isFixed = drawn.has(row.position);
    const shares = reordered.slots[i]?.shares ?? [];
    const about = isFixed
      ? 'Has drawn'
      : from !== row.position
        ? `Was ${periodMonth(partner.terms, from)}`
        : shares.length > 1
          ? '½ hand each'
          : formatHands(shares[0]?.halves ?? 0);
    return { ...row, isFixed, meta: about, detail: `${row.drawDay} · ${about}` };
  });
}

/** What everyone agreed to before any money moved, so it stays. */
export const fixedRows = ({ terms }: Partner): readonly { label: string; value: string }[] => [
  { label: 'Hand amount', value: formatMoney(terms.handMinor) },
  { label: 'Number of hands', value: String(terms.nHands) },
  { label: 'First draw order', value: DRAW_METHODS[terms.drawMethod] },
  { label: 'Banker’s fee', value: feeText(terms.fee) },
];
