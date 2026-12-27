import { withNewDays } from '../../core/changeEvents';
import { currentPeriod, periodDates } from '../../core/dates';
import { isFormerName } from '../../core/detailEvents';
import type { CoreError, Member, MonthDays, Partner, PlainDate } from '../../core/types';
import type { Board } from '../../shell/dataPort';
import { formatDate, formatMoney } from '../format';
import { DRAW_METHODS, feeText, periodMonth } from './partner';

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

/** What everyone agreed to before any money moved, so it stays. */
export const fixedRows = ({ terms }: Partner): readonly { label: string; value: string }[] => [
  { label: 'Hand amount', value: formatMoney(terms.handMinor) },
  { label: 'Number of hands', value: String(terms.nHands) },
  { label: 'Draw order', value: DRAW_METHODS[terms.drawMethod] },
  { label: 'Banker’s fee', value: feeText(terms.fee) },
];
