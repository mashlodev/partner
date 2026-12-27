import * as fc from 'fast-check';
import { afterAll, expect, it } from 'vitest';
import { createPartner } from '../../src/core/reducer';
import { anyGroup, anyStep, setup, toBody } from '../../src/core/sample/anyEvents';
import { anyFee } from '../../src/core/sample/arbitraries';
import { BANKER, as } from '../../src/core/sample/officePartner';
import type { Actor, EventBody } from '../../src/core/types';
import { type Accepted, RUNS, SEEDS, create, expectAccepted, refusals, same } from './compare';
import { pool, value } from './database';

afterAll(async () => {
  await pool.end();
});

const accepted: Accepted = new Map();

it.concurrent.each(SEEDS)('follows the same rules as the app while running (%i)', async (seed) => {
  await fc.assert(
    fc.property(
      anyGroup,
      anyFee,
      fc.boolean(),
      fc.array(anyStep, { minLength: 30, maxLength: 90 }),
      async (groups, fee, exempt, steps) => {
        // Replays the same setup in the database, then sends the same random events to both.
        const sample = setup(groups, fee, exempt);
        const made = await create(sample.terms, 2);
        if ('error' in made) throw new Error(made.error.code);
        const banker = made.partner.members[0]!;
        const created = createPartner(
          sample.terms,
          { id: banker.id, name: 'Banker', halves: 2 },
          banker.joinedAt,
        );
        if ('error' in created) throw new Error('only the core refused');
        let state = created.state;
        for (const event of sample.events)
          state = await same(made.id, state, BANKER, event, '2026-09-02T12:00:00.000Z', accepted);
        expect(state.status).toBe('active');

        let day = 0;
        for (const choice of steps) {
          day += choice.days;
          // Any hour, because Jamaica's day changes at 5 am UTC.
          const now = new Date(
            Date.UTC(2026, 8, 25, choice.b % 24) + day * 86_400_000,
          ).toISOString();
          const event = toBody(state, choice, now.slice(0, 10));
          const by = 'memberId' in event && choice.c % 2 === 1 ? as(event.memberId) : BANKER;
          state = await same(made.id, state, by, event, now, accepted);
        }
        expect(await value('select app.broken_link($1)', [made.id])).toBeNull();
      },
    ),
    { numRuns: RUNS, seed, endOnFailure: true },
  );
});

it('closes a swap of the exempt last slot once that month has throws', async () => {
  // Random events almost never line this up.
  const { terms, events } = setup(['whole'], { kind: 'none' }, true);
  const made = await create(terms, 2);
  if ('error' in made) throw new Error(made.error.code);
  const banker = made.partner.members[0]!;
  const created = createPartner(
    terms,
    { id: banker.id, name: 'Banker', halves: 2 },
    banker.joinedAt,
  );
  if ('error' in created) throw new Error('only the core refused');
  const now = '2026-10-15T12:00:00.000Z';
  let state = created.state;
  const pay = { period: 2, amountMinor: 1_000_002, method: 'cash', paidOn: '2026-10-15' } as const;
  for (const event of [
    ...events,
    { type: 'record-throw', memberId: 'm1', ...pay },
    { type: 'record-throw', memberId: banker.id, ...pay },
    { type: 'request-swap', memberId: banker.id, slots: [1, 2], reason: 'why' },
  ] as const)
    state = await same(made.id, state, BANKER, event, now, accepted);
  const swapId = state.swaps[0]!.id;
  const agree = { type: 'agree-swap', swapId, memberId: 'm1' } as const;
  state = await same(made.id, state, as('m1'), agree, now, accepted);
  state = await same(made.id, state, BANKER, { type: 'approve-swap', swapId }, now, accepted);
  expect(state.swaps[0]?.status).toBe('open');
});

it('keeps the same slots where they are when the order changes', async () => {
  // Random orders seldom meet a locked slot, a first-draw fee or a last month that has begun.
  const { terms, events } = setup(['whole', 'whole', 'pair'], { kind: 'first-draw' }, true);
  const made = await create(terms, 2);
  if ('error' in made) throw new Error(made.error.code);
  const banker = made.partner.members[0]!;
  const created = createPartner(
    terms,
    { id: banker.id, name: 'Banker', halves: 2 },
    banker.joinedAt,
  );
  if ('error' in created) throw new Error('only the core refused');
  let state = created.state;
  const send = async (event: EventBody, now = '2026-10-01T12:00:00.000Z') => {
    const before = state;
    state = await same(made.id, state, BANKER, event, now, accepted);
    return state === before ? 'refused' : 'accepted';
  };
  for (const event of events.slice(0, -1)) await send(event);
  await send({ type: 'trust-member', memberId: 'm1', reason: 'why' });
  await send({ type: 'update-terms', terms: { ...terms, lockedSlots: 2 } });
  expect(await send({ type: 'start' })).toBe('accepted');

  const order = (order: readonly unknown[]) =>
    send({ type: 'change-order', order: order as number[], reason: 'why' });
  for (const bad of [[], [1, 2, 3], [1, 2, 3, 3], [1, 2, 3, 9], [1, 2, 3.5, 4], [1, 2, 'x', 4]])
    expect(await order(bad), JSON.stringify(bad)).toBe('refused');
  expect(await order([1, 2, 3, 4])).toBe('refused');
  expect(await order([2, 1, 3, 4])).toBe('refused');
  expect(refusals).toContain('BANKER_NOT_FIRST');
  expect(await order([1, 3, 2, 4])).toBe('refused');
  expect(refusals).toContain('SLOT_LOCKED');
  expect(await order([1, 2, 4, 3])).toBe('accepted');

  const throws = { type: 'record-throw', memberId: 'm1', period: 4, method: 'cash' } as const;
  const late = '2027-01-05T12:00:00.000Z';
  expect(await send({ ...throws, amountMinor: 2, paidOn: '2027-01-05' }, late)).toBe('accepted');
  expect(await order([1, 2, 4, 3])).toBe('refused');
  expect(refusals).toContain('LAST_SLOT_FIXED');
});

it('gives the same reason for refusals that random events never reach', async () => {
  // A banker and a whole hand, then two halves that could be paired.
  const { terms, events } = setup(['whole', 'pair'], { kind: 'none' }, false);
  const made = await create(terms, 2);
  if ('error' in made) throw new Error(made.error.code);
  const banker = made.partner.members[0]!;
  const created = createPartner(
    terms,
    { id: banker.id, name: 'Banker', halves: 2 },
    banker.joinedAt,
  );
  if ('error' in created) throw new Error('only the core refused');
  const now = '2026-10-15T12:00:00.000Z';
  let state = created.state;
  const send = async (event: EventBody, by: Actor = BANKER) => {
    const before = state;
    state = await same(made.id, state, by, event, now, accepted);
    return state === before ? 'refused' : 'accepted';
  };

  // Setting up
  expect(await send({ type: 'start' })).toBe('refused');
  const half = { type: 'add-member', name: 'Half', halves: 1, hasApp: true } as const;
  expect(await send({ ...half, memberId: 'h1', slot: 2 })).toBe('accepted');
  expect(await send({ ...half, memberId: 'h2', slot: 3 })).toBe('accepted');
  expect(await send({ type: 'start' })).toBe('refused');
  for (const [from, to] of [
    [0, 2],
    [2, 9],
    [1, 2],
    [2, 1],
    [2, 2],
  ] as const)
    expect(await send({ type: 'pair-halves', from, to }), `${from} ${to}`).toBe('refused');
  for (const memberId of ['h1', 'h2'])
    expect(await send({ type: 'remove-member', memberId })).toBe('accepted');
  for (const event of events.slice(0, -1)) expect(await send(event)).toBe('accepted');
  const locked = { ...terms, lockedSlots: 2 };
  expect(await send({ type: 'update-terms', terms: locked })).toBe('accepted');
  expect(await send({ type: 'start' })).toBe('refused');
  expect(await send({ type: 'update-terms', terms })).toBe('accepted');
  expect(await send({ type: 'start' })).toBe('accepted');

  // Running
  const pay = {
    type: 'record-throw',
    memberId: 'm1',
    period: 1,
    amountMinor: 1_000_002,
    method: 'cash',
    paidOn: '2026-10-15',
  } as const;
  for (const change of [
    { memberId: 'nobody' },
    { period: 1.5 },
    { paidOn: '2026-02-30' },
    { amountMinor: 0 },
    { amountMinor: 1.5 },
    { ref: 'x'.repeat(81) },
  ])
    expect(await send({ ...pay, ...change }), JSON.stringify(change)).toBe('refused');
  expect(await send(pay)).toBe('accepted');
  expect(await send({ type: 'pay-draw', period: 1, method: 'cash' })).toBe('refused');
  const thanks = { type: 'acknowledge-draw', drawId: 'nothing', memberId: banker.id } as const;
  expect(await send(thanks)).toBe('refused');
  const swap = { type: 'request-swap', memberId: 'm1', reason: 'why' } as const;
  for (const slots of [
    [0, 1],
    [2, 9],
    [2, 2],
    [3, 2],
  ] as const)
    expect(await send({ ...swap, slots }, as('m1')), slots.join()).toBe('refused');
  expect(await send({ ...swap, slots: [2, 3] }, as('m1'))).toBe('accepted');
  const swapId = state.swaps[0]!.id;
  const agree = { type: 'agree-swap', swapId, memberId: banker.id } as const;
  expect(await send(agree)).toBe('refused');
});

it('was tried with every kind of running event', () => {
  expectAccepted(accepted, [
    ...(['record-throw', 'confirm-throw', 'reject-throw', 'reverse-throw', 'pay-draw'] as const),
    ...([
      'acknowledge-draw',
      'dispute-draw',
      'reverse-draw',
      'request-swap',
      'agree-swap',
    ] as const),
    ...(['decline-swap', 'approve-swap', 'mark-default', 'replace-member', 'pause'] as const),
    'resume',
    'change-terms',
    'change-order',
    'update-member',
    'delete-phone',
    'delete-name',
  ]);
});
