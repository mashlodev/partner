import { currentPeriod } from '../../core/dates';
import { memberStatus, periodSummary } from '../../core/status';
import type { PlainDate } from '../../core/types';
import type { Board } from '../../shell/dataPort';
import type { ChipStatus } from '../atoms';
import { formatDate, formatMoney, plural } from '../format';
import {
  type NextThrow,
  bankerFirstName,
  chipFor,
  currentMembers,
  drawsOf,
  myDraw,
  nextThrow,
  viewerOf,
} from './partner';
import { filledText } from './setup';

export interface PartnerRow {
  readonly partnerCode: string;
  readonly name: string;
  readonly role: 'Member' | 'Banker';
  readonly kind: 'member' | 'banker' | 'starting';
  readonly meta: string;
  readonly amount: string;
  readonly status?: ChipStatus | undefined;
  readonly note?: string | undefined;
}

export function partnerRow(board: Board, today: PlainDate): PartnerRow {
  const { partner, viewer, partnerCode } = board;
  const { terms } = partner;
  const me = viewerOf(board);
  const isBanker = viewer.role === 'banker';
  const base = {
    partnerCode,
    name: terms.name,
    role: isBanker ? 'Banker' : 'Member',
    amount: formatMoney(terms.handMinor),
  } as const;

  if (partner.status === 'draft') {
    const positions = me ? drawsOf(partner, me.id) : [];
    const starts = `Starts ${formatDate(terms.startDate, 'day-month')}`;
    return {
      ...base,
      kind: 'starting',
      note: 'Starts soon',
      meta: isBanker
        ? `Setting up · ${filledText(partner).text}`
        : me?.status === 'requested'
          ? `Waiting for ${bankerFirstName(partner)} to approve you`
          : `${starts} · your slot ${positions.map((d) => String(d.position)).join(', ')}`,
    };
  }

  const period = currentPeriod(terms, today);
  const waiting = periodSummary(partner, period, today).counts.pending;
  if (isBanker)
    return {
      ...base,
      kind: 'banker',
      meta: `${plural(currentMembers(partner).length, 'member')} · ${
        waiting > 0 ? `${plural(waiting, 'throw')} to confirm` : 'nothing to confirm'
      }`,
      status: waiting > 0 ? 'pending' : undefined,
      note: waiting > 0 ? undefined : 'Up to date',
    };
  const draw = me && myDraw(partner, me.id);
  return {
    ...base,
    kind: 'member',
    meta: draw
      ? `Your draw: slot ${String(draw.position)} · ${formatDate(draw.drawDate, 'month-year')}`
      : 'No draw',
    status: me
      ? (nextThrow(partner, me.id, today)?.status ??
        chipFor(memberStatus(partner, me.id, period, today)))
      : undefined,
  };
}

export interface HomeHero {
  readonly board: Board;
  readonly next: NextThrow;
}

/** The throw to show first: whichever was due soonest, across every partner on this phone. */
export function mostUrgent(boards: readonly Board[], today: PlainDate): HomeHero | null {
  const due = boards.flatMap((board): HomeHero[] => {
    const me = viewerOf(board);
    const next = me && nextThrow(board.partner, me.id, today);
    return next ? [{ board, next }] : [];
  });
  // On the same day, a partner you're only a member of comes first: that money is going to someone.
  const rank = ({ board }: HomeHero) => (board.viewer.role === 'member' ? 0 : 1);
  return [...due].sort((a, b) => a.next.daysLeft - b.next.daysLeft || rank(a) - rank(b))[0] ?? null;
}

export const throwsDue = (boards: readonly Board[], today: PlainDate): number =>
  boards.filter((board) => {
    const me = viewerOf(board);
    return me && nextThrow(board.partner, me.id, today) !== null;
  }).length;

export function greeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  return hour < 17 ? 'Good afternoon' : 'Good evening';
}
