import { currentPeriod, jamaicaDate, parseDate } from './dates';
import type { Handlers } from './events';
import {
  dueMinor,
  findMember,
  hasDrawn,
  isReversed,
  liveDraws,
  liveThrows,
  sum,
  totalThrown,
} from './ledger';
import { feeOn, netDraw, potMinor, slotPayouts } from './money';
import { isBlank } from './setup';
import { newMember, updateMember } from './setupEvents';
import {
  type Draw,
  type Failure,
  type Instant,
  type Partner,
  type Payout,
  type Swap,
  type Throw,
  fail,
} from './types';

type RunEvent =
  | 'record-throw'
  | 'confirm-throw'
  | 'reject-throw'
  | 'reverse-throw'
  | 'pay-draw'
  | 'acknowledge-draw'
  | 'dispute-draw'
  | 'reverse-draw'
  | 'request-swap'
  | 'agree-swap'
  | 'decline-swap'
  | 'approve-swap'
  | 'mark-default'
  | 'replace-member'
  | 'pause'
  | 'resume';

const periodIsOpen = ({ terms }: Partner, period: number, now: Instant) =>
  Number.isInteger(period) && period >= 1 && period <= currentPeriod(terms, jamaicaDate(now));

/** Confirms or rejects a pending throw. Anything already decided stays as it is (BR-9). */
function decide(
  state: Partner,
  throwId: string,
  decision: Partial<Throw>,
): Partial<Partner> | Failure {
  const target = state.throws.find((t) => t.id === throwId);
  if (!target) return fail('THROW_NOT_FOUND', 'throwId');
  if (target.status !== 'pending') return fail('THROW_NOT_PENDING', 'throwId');
  return { throws: state.throws.map((t) => (t === target ? { ...t, ...decision } : t)) };
}

/** The drawer's answer to "did you get it?". */
function answerPayout(
  state: Partner,
  drawId: string,
  memberId: string,
  answer: Partial<Payout>,
): Partial<Partner> | Failure {
  const draw = state.draws.find((d) => d.id === drawId);
  const payout = draw?.payouts.find((p) => p.memberId === memberId);
  if (!draw || !payout) return fail('DRAW_NOT_FOUND', 'drawId');
  if (isReversed(state, drawId)) return fail('ALREADY_REVERSED', 'drawId');
  if (payout.acknowledgedAt !== undefined) return fail('ALREADY_ACKNOWLEDGED', 'drawId');
  const payouts = draw.payouts.map((p) => (p === payout ? { ...p, ...answer } : p));
  return { draws: state.draws.map((d) => (d === draw ? { ...d, payouts } : d)) };
}

const ownersOf = (state: Partner, positions: readonly number[]): string[] =>
  positions.flatMap((p) => state.slots[p - 1]?.shares.map((share) => share.memberId) ?? []);

function openSwap(state: Partner, swapId: string): { readonly swap: Swap } | Failure {
  const swap = state.swaps.find((s) => s.id === swapId);
  if (!swap) return fail('SWAP_NOT_FOUND', 'swapId');
  return swap.status === 'open' ? { swap } : fail('SWAP_CLOSED', 'swapId');
}

const updateSwap = (state: Partner, swap: Swap, change: Partial<Swap>): Partial<Partner> => ({
  swaps: state.swaps.map((s) => (s === swap ? { ...s, ...change } : s)),
});

export const runHandlers: Handlers<RunEvent> = {
  'record-throw': (state, event, now) => {
    const { id, by, memberId, period, amountMinor, method, paidOn, ref } = event;
    const member = findMember(state, memberId);
    if (!member) return fail('MEMBER_NOT_FOUND', 'memberId');
    if (!periodIsOpen(state, period, now)) return fail('PERIOD_NOT_OPEN', 'period');
    if (!parseDate(paidOn)) return fail('DATE_INVALID', 'paidOn');
    if (paidOn > jamaicaDate(now)) return fail('DATE_IN_FUTURE', 'paidOn');

    const due = dueMinor(state, member, period);
    if (due === 0) return fail('NOTHING_OWED', 'period');
    const paid = totalThrown(
      liveThrows(state).filter((t) => t.memberId === memberId && t.period === period),
    );
    const left = due - paid.confirmedMinor - paid.pendingMinor;
    if (left === 0) return fail('ALREADY_THROWN', 'period');
    if (!Number.isInteger(amountMinor) || amountMinor <= 0)
      return fail('AMOUNT_INVALID', 'amountMinor');
    if (amountMinor > left) return fail('AMOUNT_TOO_HIGH', 'amountMinor');

    const byBanker = by.role === 'banker';
    const recorded: Throw = {
      id,
      memberId,
      period,
      amountMinor,
      method,
      paidOn,
      ...(ref !== undefined && { ref }),
      enteredBy: byBanker ? 'banker' : 'member',
      // The banker has the money in hand, so there is nothing left to confirm (FR-23).
      ...(byBanker ? { status: 'confirmed', decidedAt: now } : { status: 'pending' }),
    };
    return { throws: [...state.throws, recorded] };
  },

  'confirm-throw': (state, { throwId }, now) =>
    decide(state, throwId, { status: 'confirmed', decidedAt: now }),

  'reject-throw': (state, { throwId, reason }, now) =>
    decide(state, throwId, { status: 'rejected', decidedAt: now, reason }),

  'reverse-throw': (state, { id, throwId, reason }, now) => {
    const target = state.throws.find((t) => t.id === throwId);
    if (!target) return fail('THROW_NOT_FOUND', 'throwId');
    if (target.status !== 'confirmed') return fail('THROW_NOT_CONFIRMED', 'throwId');
    if (isReversed(state, throwId)) return fail('ALREADY_REVERSED', 'throwId');
    // The money has gone out, so the draw has to be reversed first.
    if (hasDrawn(state, target.period)) return fail('DRAW_ALREADY_PAID', 'throwId');
    return { reversals: [...state.reversals, { id, targetId: throwId, reason, at: now }] };
  },

  'pay-draw': (state, { id, period, method, ref, shortReason }, now) => {
    if (!periodIsOpen(state, period, now)) return fail('PERIOD_NOT_OPEN', 'period');
    const { terms } = state;
    const collected = totalThrown(
      liveThrows(state).filter((t) => t.period === period),
    ).confirmedMinor;
    const earlier = liveDraws(state, period);
    const grossMinor = collected - sum(earlier.map((d) => d.grossMinor));
    if (grossMinor <= 0) return fail('NOTHING_TO_PAY', 'period');

    const isShort = collected < potMinor(terms, period);
    if (isShort && isBlank(shortReason ?? '')) return fail('POT_SHORT', 'shortReason');

    // Work out the fee and payouts on everything collected, then take off what already went out.
    const paidBefore = (memberId: string) =>
      sum(
        earlier
          .flatMap((d) => d.payouts.filter((p) => p.memberId === memberId))
          .map((p) => p.amountMinor),
      );
    const shares = state.slots[period - 1]?.shares ?? [];
    const draw: Draw = {
      id,
      period,
      grossMinor,
      feeMinor: feeOn(terms, collected) - sum(earlier.map((d) => d.feeMinor)),
      payouts: slotPayouts(netDraw(terms, collected), shares).map(({ memberId, amountMinor }) => ({
        memberId,
        amountMinor: amountMinor - paidBefore(memberId),
      })),
      method,
      ...(ref !== undefined && { ref }),
      paidAt: now,
      ...(isShort && shortReason !== undefined && { shortReason }),
    };
    return { draws: [...state.draws, draw] };
  },

  'acknowledge-draw': (state, { drawId, memberId }, now) =>
    answerPayout(state, drawId, memberId, { acknowledgedAt: now }),

  'dispute-draw': (state, { drawId, memberId, reason }) =>
    answerPayout(state, drawId, memberId, { problem: reason }),

  'reverse-draw': (state, { id, drawId, reason }, now) => {
    if (!state.draws.some((d) => d.id === drawId)) return fail('DRAW_NOT_FOUND', 'drawId');
    if (isReversed(state, drawId)) return fail('ALREADY_REVERSED', 'drawId');
    return { reversals: [...state.reversals, { id, targetId: drawId, reason, at: now }] };
  },

  'request-swap': (state, { id, memberId, slots, reason }) => {
    const [mine, theirs] = slots;
    const missing = slots.find((position) => !state.slots[position - 1]);
    if (missing !== undefined) return fail('SLOT_NOT_FOUND', `slot-${String(missing)}`);
    if (!ownersOf(state, [mine]).includes(memberId)) return fail('NOT_ALLOWED', 'slots');
    if (mine === theirs) return fail('SLOT_TAKEN', 'slots');
    if (slots.some((position) => hasDrawn(state, position)))
      return fail('SLOT_ALREADY_DRAWN', 'slots');
    const swap: Swap = {
      id,
      slots,
      requestedBy: memberId,
      reason,
      agreedBy: [memberId],
      status: 'open',
    };
    return { swaps: [...state.swaps, swap] };
  },

  'agree-swap': (state, { swapId, memberId }) => {
    const found = openSwap(state, swapId);
    if ('error' in found) return found;
    const { swap } = found;
    if (!ownersOf(state, swap.slots).includes(memberId)) return fail('NOT_ALLOWED', 'swapId');
    return updateSwap(state, swap, { agreedBy: [...new Set([...swap.agreedBy, memberId])] });
  },

  'decline-swap': (state, { swapId, by }) => {
    const found = openSwap(state, swapId);
    if ('error' in found) return found;
    const isOwner = by.role === 'member' && ownersOf(state, found.swap.slots).includes(by.memberId);
    if (by.role !== 'banker' && !isOwner) return fail('NOT_ALLOWED', 'swapId');
    return updateSwap(state, found.swap, { status: 'declined' });
  },

  'approve-swap': (state, { swapId }) => {
    const found = openSwap(state, swapId);
    if ('error' in found) return found;
    const { swap } = found;
    const [a, b] = swap.slots;
    if (hasDrawn(state, a) || hasDrawn(state, b)) return fail('SLOT_ALREADY_DRAWN', 'swapId');
    // Everyone who holds part of either slot has to agree (BR-6), including after a replacement.
    if (!ownersOf(state, swap.slots).every((id) => swap.agreedBy.includes(id)))
      return fail('SWAP_NOT_AGREED', 'swapId');
    const { lastDrawerExempt, nHands } = state.terms;
    const movesExemption = lastDrawerExempt && swap.slots.includes(nHands);
    if (movesExemption && liveThrows(state).some((t) => t.period === nHands))
      return fail('SWAP_CLOSED', 'swapId');

    const sharesAt = (position: number) => state.slots[position - 1]?.shares ?? [];
    return {
      ...updateSwap(state, swap, { status: 'approved' }),
      slots: state.slots.map((slot) => {
        if (slot.position === a) return { ...slot, shares: sharesAt(b) };
        if (slot.position === b) return { ...slot, shares: sharesAt(a) };
        return slot;
      }),
    };
  },

  'mark-default': (state, { memberId }) =>
    findMember(state, memberId)?.status === 'active'
      ? { members: updateMember(state.members, memberId, { status: 'defaulted' }) }
      : fail('MEMBER_NOT_FOUND', 'memberId'),

  'replace-member': (state, event, now) => {
    const { oldMemberId, memberId: id, name, phone, hasApp, partnersCompleted } = event;
    const old = findMember(state, oldMemberId);
    if (!old || old.status === 'replaced') return fail('MEMBER_NOT_FOUND', 'oldMemberId');
    if (old.isBanker) return fail('CANNOT_REMOVE_BANKER', 'oldMemberId');
    const isTheirs = (memberId: string) => memberId === oldMemberId;
    if (
      state.slots.some(
        (s) => s.shares.some((x) => isTheirs(x.memberId)) && hasDrawn(state, s.position),
      )
    )
      return fail('MEMBER_HAS_DRAWN', 'oldMemberId');

    // The new member starts this month, or next month if this month's hand is already in.
    const current = currentPeriod(state.terms, jamaicaDate(now));
    const thrown = liveThrows(state).some((t) => isTheirs(t.memberId) && t.period === current);
    const fromPeriod = Math.max(old.fromPeriod, thrown ? current + 1 : current);
    // Otherwise they would collect a pot without ever throwing a hand.
    if (fromPeriod > state.terms.nHands) return fail('NOTHING_OWED', 'oldMemberId');
    const added = newMember(
      state.members,
      {
        id,
        name,
        phone,
        hasApp,
        partnersCompleted,
        halves: old.halves,
        addedBy: 'banker',
        status: 'active',
        fromPeriod,
      },
      now,
    );
    if ('error' in added) return added;
    return {
      members: [
        ...updateMember(state.members, oldMemberId, {
          status: 'replaced',
          toPeriod: fromPeriod - 1,
        }),
        added.member,
      ],
      slots: state.slots.map((slot) => ({
        ...slot,
        shares: slot.shares.map((x) => (isTheirs(x.memberId) ? { ...x, memberId: id } : x)),
      })),
    };
  },

  pause: () => ({ status: 'paused' }),
  resume: () => ({ status: 'active' }),
};
