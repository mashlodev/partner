import * as fc from 'fast-check';
import { daysIn } from '../dates';
import { createPartner } from '../reducer';
import type { EventBody, Partner, Terms } from '../types';
import { BANKER, NOW, OFFICE_TERMS, step } from './officePartner';
import { ok } from './ok';

const nat = fc.nat(1000);
export const anyStep = fc.record({ kind: nat, a: nat, b: nat, c: nat, days: fc.nat(9) });
export const anyGroup = fc.array(fc.constantFrom('whole', 'pair', 'one-and-half'), {
  minLength: 1,
  maxLength: 4,
});
const pick = <T>(list: readonly T[], n: number): T | undefined =>
  list[n % Math.max(1, list.length)];

/** The terms and events that set up a partner made of these groups, ready to run. */
export function setup(
  groups: string[],
  fee: typeof OFFICE_TERMS.fee,
  lastDrawerExempt: boolean,
): { readonly terms: Terms; readonly events: readonly EventBody[] } {
  const hands = groups.flatMap((g) => (g === 'whole' ? [[2]] : g === 'pair' ? [[1, 1]] : [[3, 1]]));
  const nHands = 1 + hands.flat().reduce((x, y) => x + y, 0) / 2;
  // An odd number of cents per half hand, to make rounding matter.
  const terms = { ...OFFICE_TERMS, handMinor: 1_000_002, nHands, fee, lastDrawerExempt };
  let s = ok(createPartner(terms, { id: 'm0', name: 'Banker', halves: 2 }, NOW)).state;
  const events: EventBody[] = [];
  for (const group of hands) {
    // The second member of a pair asks for the slot holding the first one's half.
    let slot: number | undefined;
    for (const halves of group) {
      const n = events.length + 1;
      const memberId = `m${String(n)}`;
      const event: EventBody = {
        type: 'add-member',
        memberId,
        name: memberId,
        ...(n % 2 === 1 && { phone: `876-555-010${String(n)}` }),
        halves,
        hasApp: n % 3 !== 0,
        ...(slot !== undefined && { slot }),
      };
      events.push(event);
      s = step(s, BANKER, event);
      slot = s.slots.find((x) => x.shares.length === 1 && x.shares[0]?.halves === 1)?.position;
    }
  }
  return { terms, events: [...events, { type: 'start' }] };
}

export function start(...choices: Parameters<typeof setup>): Partner {
  const { terms, events } = setup(...choices);
  const { state } = ok(createPartner(terms, { id: 'm0', name: 'Banker', halves: 2 }, NOW));
  return events.reduce((s, event) => step(s, BANKER, event), state);
}

export function toBody(
  s: Partner,
  { kind, a, b, c }: { kind: number; a: number; b: number; c: number },
  today: string,
): EventBody {
  const period = (b % s.terms.nHands) + 1;
  const member = pick(s.members, a)!;
  const throwId = pick(s.throws, a)?.id ?? 'none';
  const drawId = pick(s.draws, a)?.id ?? 'none';
  // Mostly a swap still open, and the next owner who has not agreed, so that some get approved.
  const open = s.swaps.filter((x) => x.status === 'open');
  const swap = pick(open.length > 0 && c % 4 !== 0 ? open : s.swaps, a);
  const waitingFor = swap?.slots
    .flatMap((p) => s.slots[p - 1]?.shares ?? [])
    .find((x) => !swap.agreedBy.includes(x.memberId))?.memberId;
  const reason = 'why';
  const amountMinor = c % 3 === 0 ? 1 + c : (s.terms.handMinor / 2) * member.halves;
  const mine = s.slots.find((x) => x.shares.some((y) => y.memberId === member.id))?.position ?? 1;
  const all: EventBody[] = [
    {
      type: 'record-throw',
      memberId: member.id,
      period,
      amountMinor,
      method: 'cash',
      paidOn: today,
    },
    {
      type: 'record-throw',
      memberId: member.id,
      period,
      amountMinor,
      method: 'cash',
      paidOn: today,
    },
    {
      type: 'record-throw',
      memberId: member.id,
      period,
      amountMinor,
      method: 'lynk',
      paidOn: today,
    },
    {
      type: 'confirm-throw',
      throwId: s.throws.find((t) => t.status === 'pending')?.id ?? 'none',
    },
    { type: 'reject-throw', throwId, reason },
    { type: 'reverse-throw', throwId, reason },
    { type: 'pay-draw', period, method: 'bank', shortReason: reason },
    {
      type: 'acknowledge-draw',
      drawId,
      memberId: s.draws.find((d) => d.id === drawId)?.payouts[0]?.memberId ?? 'none',
    },
    {
      type: 'dispute-draw',
      drawId,
      memberId: s.draws.find((d) => d.id === drawId)?.payouts[0]?.memberId ?? 'none',
      reason,
    },
    { type: 'reverse-draw', drawId, reason },
    { type: 'request-swap', memberId: member.id, slots: [mine, period], reason },
    {
      type: 'agree-swap',
      swapId: swap?.id ?? 'none',
      memberId: (b % 4 === 0 ? undefined : waitingFor) ?? member.id,
    },
    { type: 'approve-swap', swapId: swap?.id ?? 'none' },
    { type: 'decline-swap', swapId: c % 4 === 0 ? (swap?.id ?? 'none') : 'none' },
    { type: 'mark-default', memberId: member.id, reason },
    {
      type: 'replace-member',
      oldMemberId: member.id,
      memberId: `n${String(a)}-${String(b)}`,
      name: 'New',
      hasApp: true,
      reason,
    },
    { type: c % 2 === 0 ? 'pause' : 'resume', reason },
    { type: 'resume' },
    {
      type: 'change-terms',
      name: c % 5 === 0 ? s.terms.name : ` Partner ${String(c)}`,
      // Often the days it already has, or the ones it had before.
      ...(b % 3 === 0
        ? daysIn(s.terms, 1)
        : { dueDay: 1 + (a % 31), drawDay: 1 + (b % 31), graceDays: c % 29 }),
    },
    {
      type: 'change-terms',
      name: s.terms.name,
      dueDay: s.terms.dueDay,
      drawDay: s.terms.drawDay,
      graceDays: c % 10,
    },
    {
      type: 'update-member',
      memberId: member.id,
      name: c % 4 === 0 ? member.name : c % 9 === 0 ? ' ' : `Renamed ${String(c)} `,
      ...(b % 3 !== 0 && { phone: `876-555-0${String(100 + (b % 900))}` }),
      hasApp: c % 2 === 0,
    },
    // Any two slots exchanged, and now and then an order that names one slot twice.
    {
      type: 'change-order',
      order: s.slots.map(({ position }) => {
        const other = ((a + b) % s.terms.nHands) + 1;
        if (c % 7 === 0) return period;
        return position === period ? other : position === other ? period : position;
      }),
      reason: c % 11 === 0 ? ' ' : reason,
    },
    { type: 'delete-phone', memberId: member.id },
    { type: 'delete-name', memberId: member.id },
  ];
  return pick(all, kind)!;
}
