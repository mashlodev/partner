import { jamaicaDate, periodDates } from '../../core/dates';
import { findMember, isReversed } from '../../core/ledger';
import type { Draw, Instant } from '../../core/types';
import type { Board } from '../../shell/dataPort';
import { firstName, formatDate, formatMoney, formatTime, initials } from '../format';
import {
  bankerFirstName,
  bankerOf,
  currentMembers,
  feeText,
  methodName,
  periodMonth,
  positionsOf,
} from './partner';

const at = (instant: Instant, separator = ' · ') =>
  `${formatDate(jamaicaDate(instant))}${separator}${formatTime(instant)}`;

/** "OFC-2612": the partner's letters, then the year and month of the draw. */
function receiptPrefix({ partnerCode, partner }: Board, period: number): string {
  const { drawDate } = periodDates(partner.terms, period);
  return `${partnerCode.slice(0, 3)}-${drawDate.slice(2, 4)}${drawDate.slice(5, 7)}`;
}

export interface ThrowReceipt {
  readonly number: string;
  readonly state: 'pending' | 'confirmed' | 'rejected' | 'reversed';
  readonly title: string;
  readonly text: string;
  readonly amount: string;
  readonly partner: string;
  readonly period: string;
  readonly paidOn: string;
  readonly method: string;
  readonly ref?: string | undefined;
  readonly banker: string;
  readonly decidedText: string;
}

export function throwReceipt(board: Board, throwId: string): ThrowReceipt | null {
  const { partner, viewer } = board;
  const found = partner.throws.find((t) => t.id === throwId);
  const member = found && findMember(partner, found.memberId);
  if (!found || !member) return null;
  const state = isReversed(partner, throwId) ? 'reversed' : found.status;
  const month = periodMonth(partner.terms, found.period);
  const banker = bankerFirstName(partner);
  const isMine = viewer.role === 'member' && viewer.memberId === member.id;
  const whose = isMine ? 'your' : `${firstName(member.name)}’s`;
  const reason =
    found.reason ?? partner.reversals.find((r) => r.targetId === throwId)?.reason ?? '';
  const words = {
    pending: [`Sent to ${banker}`, `${banker} still has to confirm ${whose} ${month} hand.`],
    confirmed: [
      'Throw confirmed',
      viewer.role === 'banker'
        ? `You confirmed ${whose} ${month} hand for ${partner.terms.name}.`
        : `${banker} confirmed ${whose} ${month} hand for ${partner.terms.name}.`,
    ],
    rejected: ['Throw rejected', `${banker} rejected this throw: ${reason}`],
    reversed: ['Throw reversed', `${banker} reversed this throw: ${reason}`],
  }[state];
  const slot = String(positionsOf(partner, member.id)[0] ?? 0).padStart(2, '0');
  // A second part-payment in the same month needs its own number.
  const nth = partner.throws
    .filter((t) => t.memberId === member.id && t.period === found.period)
    .indexOf(found);
  return {
    number: `${receiptPrefix(board, found.period)}-${initials(member.name)}${slot}${nth > 0 ? `-${String(nth + 1)}` : ''}`,
    state,
    title: words[0] ?? '',
    text: words[1] ?? '',
    amount: formatMoney(found.amountMinor, { cents: true }),
    partner: partner.terms.name,
    period: `${month} · ${String(found.period)} of ${String(partner.terms.nHands)}`,
    paidOn: formatDate(found.paidOn),
    method: methodName(found.method),
    ref: found.ref,
    banker: bankerOf(partner)?.name ?? '',
    decidedText: found.decidedAt ? at(found.decidedAt, ', ') : 'Not confirmed yet',
  };
}

export interface DrawReceipt {
  readonly number: string;
  readonly title: string;
  readonly text: string;
  readonly details: readonly (readonly [string, string])[];
  readonly breakdown: readonly (readonly [string, string])[];
  readonly status: 'Received' | 'Waiting for them to confirm' | 'Something’s wrong' | 'Reversed';
  readonly net: string;
  readonly seenBy: number;
}

export function drawStatus(board: Board, draw: Draw): DrawReceipt['status'] {
  if (isReversed(board.partner, draw.id)) return 'Reversed';
  if (draw.payouts.every((p) => p.acknowledgedAt !== undefined)) return 'Received';
  return draw.payouts.some((p) => p.problem !== undefined && p.acknowledgedAt === undefined)
    ? 'Something’s wrong'
    : 'Waiting for them to confirm';
}

export function drawReceipt(board: Board, drawId: string): DrawReceipt | null {
  const { partner } = board;
  const draw = partner.draws.find((d) => d.id === drawId);
  if (!draw) return null;
  const month = periodMonth(partner.terms, draw.period);
  const names = draw.payouts.map((p) => findMember(partner, p.memberId)?.name ?? '').join(' and ');
  const status = drawStatus(board, draw);
  const nth = partner.draws.filter((d) => d.period === draw.period).indexOf(draw);
  const text = {
    Received: `${names} confirmed receiving the ${month} draw.`,
    'Waiting for them to confirm': `${names} still ${draw.payouts.length > 1 ? 'have' : 'has'} to confirm the ${month} draw.`,
    'Something’s wrong': `${names} said: ${draw.payouts.find((p) => p.problem)?.problem ?? ''}`,
    Reversed: `This payment was reversed: ${partner.reversals.find((r) => r.targetId === drawId)?.reason ?? ''}`,
  }[status];
  return {
    number: `${receiptPrefix(board, draw.period)}-D${String(draw.period).padStart(2, '0')}${nth > 0 ? `-${String(nth + 1)}` : ''}`,
    title: status === 'Reversed' ? 'Draw reversed' : 'Draw paid out',
    text,
    status,
    details: [
      ['Paid on', at(draw.paidAt)],
      ['Method', [methodName(draw.method), draw.ref].filter(Boolean).join(' · ')],
      ['Paid to', names],
      ...(draw.shortReason === undefined ? [] : [['Paid short', draw.shortReason] as const]),
    ],
    breakdown: [
      ['Confirmed throws', formatMoney(draw.grossMinor)],
      [`Banker’s fee (${feeText(partner.terms.fee).toLowerCase()})`, formatMoney(draw.feeMinor)],
    ],
    net: formatMoney(draw.grossMinor - draw.feeMinor, { cents: true }),
    seenBy: currentMembers(partner).length,
  };
}

/** A payout the viewer has been asked to confirm. */
export function payoutToAnswer(
  board: Board,
): { readonly draw: Draw; readonly amountMinor: number; readonly memberId: string } | null {
  const { partner, viewer } = board;
  if (viewer.role !== 'member') return null;
  for (const draw of partner.draws) {
    if (isReversed(partner, draw.id)) continue;
    const mine = draw.payouts.find((p) => p.memberId === viewer.memberId);
    if (mine && mine.acknowledgedAt === undefined)
      return { draw, amountMinor: mine.amountMinor, memberId: viewer.memberId };
  }
  return null;
}
