import type { Handlers } from './events';
import { hasDrawn, liveThrows } from './ledger';
import { trustedIds } from './setup';
import { lockedSlotProblems, reorderSlots } from './slots';
import { type Slot, type SlotMove, type Swap, fail } from './types';

/** Whose draw moves in a new order, by the slot they now have. */
export const slotMoves = (slots: readonly Slot[], order: readonly number[]): readonly SlotMove[] =>
  order.flatMap((from, i) =>
    from === i + 1
      ? []
      : (slots[from - 1]?.shares ?? []).map(({ memberId }) => ({ memberId, from, to: i + 1 })),
  );

export const orderHandlers: Handlers<'change-order'> = {
  'change-order': (state, { order }) => {
    const { terms } = state;
    const reordered = reorderSlots(state.slots, order);
    if ('error' in reordered) return reordered;
    const { slots } = reordered;
    const moved = new Set(order.filter((from, i) => from !== i + 1));
    if (moved.size === 0) return fail('NOTHING_CHANGED', 'order');
    const drawn = [...moved].sort((a, b) => a - b).find((position) => hasDrawn(state, position));
    if (drawn !== undefined) return fail('SLOT_ALREADY_DRAWN', `slot-${String(drawn)}`);

    const bankerId = state.members.find((member) => member.isBanker)?.id;
    const bankerIsFirst = slots[0]?.shares.every((share) => share.memberId === bankerId);
    if (terms.fee.kind === 'first-draw' && moved.has(1) && !bankerIsFirst)
      return fail('BANKER_NOT_FIRST', 'slot-1');
    // Its drawer throws less that month, so another drawer would change what is owed.
    const isLastFixed =
      terms.lastDrawerExempt && liveThrows(state).some((t) => t.period === terms.nHands);
    if (isLastFixed && moved.has(terms.nHands))
      return fail('LAST_SLOT_FIXED', `slot-${String(terms.nHands)}`);
    // Only slots that moved: an agreed swap may have put someone in a locked slot already.
    const locked = lockedSlotProblems(slots, terms.lockedSlots, trustedIds(state.members)).find(
      (position) => moved.has(position),
    );
    if (locked !== undefined) return fail('SLOT_LOCKED', `slot-${String(locked)}`);

    // They agreed to draw in another month, so they need to see the new one.
    const movers = new Set(slotMoves(state.slots, order).map((move) => move.memberId));
    const members = state.members.map((member) => {
      if (!movers.has(member.id)) return member;
      const { termsAcceptedAt: _old, ...rest } = member;
      return rest;
    });
    // What was agreed was about the old order. Approved later, it would move people again.
    const swaps = state.swaps.map((swap): Swap =>
      swap.status === 'open' && swap.slots.some((position) => moved.has(position))
        ? { ...swap, status: 'declined' }
        : swap,
    );
    return { slots, members, swaps };
  },
};
