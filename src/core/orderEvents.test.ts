import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { apply } from './reducer';
import { BANKER, NOW, as, officeDecember, officeDraft } from './sample/officePartner';
import { ok } from './sample/ok';
import { moveInOrder, reorderSlots } from './slots';
import { reconcile } from './status';
import type { Actor, EventBody, Partner } from './types';

/** December: slots 1 to 3 have drawn, and the fourth is next. */
const december = officeDecember();
let n = 0;
const send = (state: Partner, event: EventBody, by: Actor = BANKER, now = NOW) =>
  apply(state, { ...event, by, id: `o${String(++n)}` }, now);
const errorOf = (...args: Parameters<typeof send>) => {
  const result = send(...args);
  return 'error' in result ? result.error : null;
};
const asItIs = december.slots.map((s) => s.position);
/** The order with two slots exchanged. */
const exchanged = (a: number, b: number) => asItIs.map((p) => (p === a ? b : p === b ? a : p));
const change = (order: readonly number[], reason = 'Hospital bill'): EventBody => ({
  type: 'change-order',
  order,
  reason,
});
const whoAt = (state: Partner, position: number) =>
  state.slots[position - 1]?.shares.map((s) => s.memberId);

describe('changing the draw order after the start', () => {
  it('moves only the slots asked for, and no money', () => {
    const { state } = ok(send(december, change(exchanged(4, 6))));
    expect(whoAt(state, 4)).toEqual(whoAt(december, 6));
    expect(whoAt(state, 6)).toEqual(whoAt(december, 4));
    expect(state.slots.filter((s) => s.position !== 4 && s.position !== 6)).toEqual(
      december.slots.filter((s) => s.position !== 4 && s.position !== 6),
    );
    expect(state.throws).toEqual(december.throws);
    expect(state.draws).toEqual(december.draws);
    expect(reconcile(state)).toEqual(reconcile(december));
  });

  it('tells everyone who moved and why, and asks only them to accept again', () => {
    const accepted: Partner = {
      ...december,
      members: december.members.map((m) => ({ ...m, termsAcceptedAt: NOW })),
    };
    // Slot 5 is shared, so three people move.
    const { state } = ok(send(accepted, change(exchanged(4, 5))));
    const moves = [
      ...(whoAt(accepted, 5) ?? []).map((memberId) => ({ memberId, from: 5, to: 4 })),
      ...(whoAt(accepted, 4) ?? []).map((memberId) => ({ memberId, from: 4, to: 5 })),
    ];
    expect(moves).toHaveLength(3);
    expect(state.log.at(-1)).toMatchObject({
      type: 'change-order',
      reason: 'Hospital bill',
      moves,
    });
    expect(state.members.filter((m) => m.termsAcceptedAt === undefined).map((m) => m.id)).toEqual(
      expect.arrayContaining(moves.map((m) => m.memberId)),
    );
    expect(state.members.filter((m) => m.termsAcceptedAt === undefined)).toHaveLength(3);
  });

  it('closes open swaps of the slots that moved, so nobody is moved twice', () => {
    const swap = (state: Partner, id: string, slots: [number, number]) =>
      ok(
        apply(
          state,
          {
            type: 'request-swap',
            memberId: whoAt(state, slots[0])![0]!,
            slots,
            reason: 'why',
            by: as(whoAt(state, slots[0])![0]!),
            id,
          },
          NOW,
        ),
      ).state;
    const asked = swap(swap(december, 'touched', [6, 8]), 'apart', [7, 9]);
    const { state } = ok(send(asked, change(exchanged(4, 6))));
    expect(state.swaps.map((s) => [s.id, s.status])).toEqual([
      ['touched', 'declined'],
      ['apart', 'open'],
    ]);
  });

  it('refuses what can’t work', () => {
    const cases: [readonly number[], string][] = [
      [asItIs, 'NOTHING_CHANGED'],
      [exchanged(3, 4), 'SLOT_ALREADY_DRAWN'],
      [[], 'SLOT_NOT_FOUND'],
      [asItIs.slice(1), 'SLOT_NOT_FOUND'],
      [[...asItIs, 13], 'SLOT_NOT_FOUND'],
      [asItIs.map((p) => (p === 5 ? 6 : p)), 'SLOT_NOT_FOUND'],
      [asItIs.map((p) => (p === 5 ? 5.5 : p)), 'SLOT_NOT_FOUND'],
    ];
    for (const [order, code] of cases)
      expect(errorOf(december, change(order))?.code, JSON.stringify(order)).toBe(code);
    expect(errorOf(december, change(exchanged(4, 6), ' '))?.code).toBe('REASON_REQUIRED');
    expect(errorOf(december, change(exchanged(4, 6)), as('you'))?.code).toBe('NOT_ALLOWED');
    expect(errorOf(officeDraft(), change(exchanged(4, 6)))?.code).toBe('WRONG_STATUS');
  });

  it('works while the partner is paused', () => {
    const paused = ok(send(december, { type: 'pause', reason: 'storm' })).state;
    expect(ok(send(paused, change(exchanged(4, 6)))).state.status).toBe('paused');
  });

  it('keeps locked slots for trusted members, but only looks at slots that moved', () => {
    const nobodyTrusted = december.members.map((m) => ({
      ...m,
      partnersCompleted: 0,
      trustedByBanker: false,
    }));
    const locked: Partner = {
      ...december,
      terms: { ...december.terms, lockedSlots: 5 },
      members: nobodyTrusted,
    };
    expect(errorOf(locked, change(exchanged(5, 7)))).toEqual({
      code: 'SLOT_LOCKED',
      field: 'slot-5',
    });
    expect(errorOf(locked, change(exchanged(6, 7)))).toBeNull();
  });

  it('keeps the banker first when the first draw is the fee', () => {
    const fresh: Partner = {
      ...december,
      terms: { ...december.terms, fee: { kind: 'first-draw' } },
      draws: [],
    };
    expect(errorOf(fresh, change(exchanged(1, 7)))?.code).toBe('BANKER_NOT_FIRST');
    expect(errorOf(fresh, change(exchanged(2, 7)))).toBeNull();
  });

  it('keeps the exempt last slot once that month has throws', () => {
    const exempt: Partner = {
      ...december,
      terms: { ...december.terms, lastDrawerExempt: true },
    };
    expect(errorOf(exempt, change(exchanged(11, 12)))).toBeNull();
    const last = { ...exempt.throws[0]!, id: 'last', period: 12 };
    const begun: Partner = { ...exempt, throws: [...exempt.throws, last] };
    expect(errorOf(begun, change(exchanged(11, 12)))?.code).toBe('LAST_SLOT_FIXED');
    expect(errorOf(begun, change(exchanged(10, 11)))).toBeNull();
  });
});

describe('moving a slot past ones that stay', () => {
  it('shifts only the free slots between', () => {
    expect(moveInOrder([1, 2, 3, 4, 5], 5, 2, new Set([1, 3]))).toEqual([1, 5, 3, 2, 4]);
    expect(moveInOrder([1, 2, 3], 1, 2, new Set([1]))).toBeNull();
    expect(moveInOrder([1, 2, 3], 2, 1, new Set([1]))).toBeNull();
    expect(moveInOrder([1, 2, 3], 2, 2, new Set())).toBeNull();
    expect(moveInOrder([1, 2, 3], 2, 9, new Set())).toBeNull();
  });

  it('always gives a full order with fixed slots in place, and moving back undoes it', () => {
    void fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 20 }),
        fc.array(fc.nat(19)),
        fc.nat(19),
        fc.nat(19),
        (size, held, a, b) => {
          const order = Array.from({ length: size }, (_, i) => i + 1);
          const fixed = new Set(held.map((x) => (x % size) + 1));
          const [from, to] = [(a % size) + 1, (b % size) + 1];
          const moved = moveInOrder(order, from, to, fixed);
          if (from === to || fixed.has(from) || fixed.has(to)) {
            expect(moved).toBeNull();
            return;
          }
          expect([...moved!].sort((x, y) => x - y)).toEqual(order);
          for (const position of fixed) expect(moved![position - 1]).toBe(position);
          expect(moved![to - 1]).toBe(from);
          expect(moveInOrder(moved!, to, from, fixed)).toEqual(order);
          expect(reorderSlots(december.slots, moved!)).toEqual(
            size === 12
              ? { slots: expect.any(Array) as unknown }
              : { error: expect.anything() as unknown },
          );
        },
      ),
    );
  });
});
