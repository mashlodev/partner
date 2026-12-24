import * as fc from 'fast-check';
import { afterAll, expect, it } from 'vitest';
import { createPartner } from '../../src/core/reducer';
import { anyFee } from '../../src/core/sample/arbitraries';
import { BANKER, OFFICE_TERMS, as } from '../../src/core/sample/officePartner';
import { validateTerms } from '../../src/core/setup';
import type { EventBody, Terms } from '../../src/core/types';
import { type Accepted, RUNS, SEEDS, create, expectAccepted, plain, same } from './compare';
import { pool } from './database';

afterAll(async () => {
  await pool.end();
});

const accepted: Accepted = new Map();

it.concurrent.each(SEEDS)(
  'follows the same rules as the app while setting up (%i)',
  async (seed) => {
    const anyTerms = fc.record({
      nHands: fc.integer({ min: 2, max: 7 }),
      lockedSlots: fc.integer({ min: 0, max: 2 }),
      fee: anyFee,
      drawDay: fc.integer({ min: 1, max: 31 }),
    });
    const anyChoice = fc.record({
      kind: fc.nat(1000),
      a: fc.nat(1000),
      b: fc.nat(1000),
      c: fc.nat(1000),
    });
    await fc.assert(
      fc.property(
        anyTerms,
        fc.integer({ min: 0, max: 3 }),
        fc.array(anyChoice, { minLength: 25, maxLength: 60 }),
        async (some, bankerHalves, choices) => {
          const terms = { ...OFFICE_TERMS, ...some };
          fc.pre(validateTerms(terms).length === 0);
          const made = await create(terms, bankerHalves);
          if ('error' in made) return;
          const banker = made.partner.members[0]!;
          const created = createPartner(
            terms,
            { id: banker.id, name: 'Banker', halves: bankerHalves },
            banker.joinedAt,
          );
          if ('error' in created) throw new Error('only the core refused');
          expect(made.partner).toEqual(plain(created.state));

          let state = created.state;
          for (const [i, { kind, a, b, c }] of choices.entries()) {
            const position = (x: number) => x % (state.terms.nHands + 2);
            const member = state.members[a % state.members.length]!;
            const memberId = a % 9 === 0 ? 'nobody' : member.id;
            const waiting = state.members.find((m) => m.status === 'requested')?.id ?? memberId;
            const halfSlots = state.slots.filter(
              (s) => s.shares.length === 1 && s.shares[0]?.halves === 1,
            );
            const slot = c % 3 === 0 ? { slot: position(b) } : {};
            const added = {
              type: 'add-member',
              memberId: c % 11 === 0 ? member.id : `m${i}`,
              name: c % 13 === 0 ? ' \u00a0' : ` Person ${i}\t`,
              halves: a % 5,
              hasApp: b % 3 !== 0,
              partnersCompleted: b % 3,
              ...slot,
            } as const;
            const events: EventBody[] = [
              added,
              added,
              added,
              added,
              { type: 'request-join', memberId: `m${i}`, name: 'Asked', halves: 1 + (a % 2) },
              { type: 'approve-join', memberId: waiting, ...slot },
              { type: 'remove-member', memberId },
              { type: 'trust-member', memberId, reason: c % 5 === 0 ? ' ' : 'why' },
              { type: 'move-slot', from: position(a), to: position(b) },
              { type: 'pair-halves', from: position(a), to: position(b) },
              {
                type: 'pair-halves',
                from: halfSlots[0]?.position ?? 1,
                to: halfSlots[1]?.position ?? 1,
              },
              { type: 'sort-slots', order: c % 2 === 0 ? 'trust' : 'joined' },
              { type: 'ballot', pinned: [], seed: a * b * c * 4 + c },
              { type: 'ballot', pinned: [position(a), position(b)], seed: a * 1_000_003 },
              { type: 'accept-terms', memberId },
              { type: 'start' },
              { type: 'start' },
              ...(c % 7 === 0 ? [{ type: 'cancel', reason: 'why' } as const] : []),
              {
                type: 'update-terms',
                terms: { ...terms, nHands: c % 9, lockedSlots: b % 4, graceDays: a % 30 },
              },
              { type: 'accept-terms', memberId: 'm0', reason: 'x'.repeat(301) } as EventBody,
            ];
            const by =
              c % 6 === 0 ? as(member.id) : c % 17 === 0 ? { role: 'guest' as const } : BANKER;
            // Some events in the same instant, because sorting by join date has to break ties.
            const now = new Date(Date.UTC(2026, 11, 24, 12, Math.floor(i / 3))).toISOString();
            state = await same(made.id, state, by, events[kind % events.length]!, now, accepted);
          }
        },
      ),
      { numRuns: RUNS, seed, endOnFailure: true },
    );
  },
);

it('was tried with every kind of setup event', () => {
  expectAccepted(accepted, [
    ...(['update-terms', 'add-member', 'request-join', 'approve-join', 'remove-member'] as const),
    ...(['trust-member', 'move-slot', 'pair-halves', 'sort-slots', 'ballot'] as const),
    ...(['accept-terms', 'start', 'cancel'] as const),
  ]);
});

it('agrees with the app on terms that are wrong', async () => {
  const wrong: Partial<Terms>[] = [
    { name: ' ' },
    { name: 'x'.repeat(81) },
    { handMinor: 3 },
    { handMinor: 0 },
    { handMinor: 1_000_000_002 },
    { handMinor: 10.5 },
    { nHands: 1 },
    { nHands: 101 },
    { startDate: '2027-02-29' },
    { startDate: 'soon' },
    { dueDay: 0 },
    { drawDay: 32 },
    { graceDays: 28 },
    { fee: { kind: 'fixed', amountMinor: 0 } },
    { fee: { kind: 'fixed', amountMinor: 11_000_000 } },
    { fee: { kind: 'percent', basisPoints: 10_000 } },
    { lockedSlots: 13 },
    { defaultAfterDays: 0 },
    { defaultAfterDays: 366 },
  ];
  for (const change of wrong) {
    const terms = { ...OFFICE_TERMS, ...change };
    const made = await create(terms, 2);
    expect(made, JSON.stringify(change)).toEqual({ error: validateTerms(terms)[0] });
  }
});
