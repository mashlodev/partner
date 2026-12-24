import { apply, createPartner } from '../reducer';
import type { Actor, EventBody, Instant, Partner, PayMethod, Terms } from '../types';
import { ok } from './ok';

export const OFFICE_TERMS: Terms = {
  name: 'Office Partner',
  currency: 'JMD',
  handMinor: 1_000_000,
  nHands: 12,
  startDate: '2026-09-30',
  dueDay: 28,
  drawDay: 30,
  graceDays: 3,
  fee: { kind: 'none' },
  drawMethod: 'banker',
  lockedSlots: 0,
  lastDrawerExempt: false,
  defaultAfterDays: null,
};
export const TODAY = '2026-12-23';
export const NOW: Instant = '2026-12-23T17:00:00Z';
export const BANKER: Actor = { role: 'banker' };
export const as = (memberId: string): Actor => ({ role: 'member', memberId });

let nextId = 0;
/** Applies one event that must succeed. */
export function step(
  state: Partner,
  by: Actor,
  body: EventBody,
  now: Instant = NOW,
  id?: string,
): Partner {
  return ok(apply(state, { ...body, by, id: id ?? `e${String(++nextId)}` }, now)).state;
}

/** [slot, id, name, halves, has the app] */
const PEOPLE: [number, string, string, number, boolean][] = [
  [1, 'kemar', 'Kemar Williams', 2, true],
  [2, 'pearl', 'Pearl Johnson', 2, false],
  [3, 'shanice', 'Shanice Campbell', 2, true],
  [4, 'andre', 'Andre Thompson', 2, true],
  [5, 'tashana', 'Tashana Reid', 1, true],
  [5, 'odane', 'Odane Grant', 1, true],
  [6, 'devon', 'Devon Edwards', 2, true],
  [7, 'you', 'Alicia Lewis', 2, true],
  [8, 'kimone', 'Kimone Bailey', 2, true],
  [9, 'rushane', 'Rushane Clarke', 2, true],
  [11, 'jodian', 'Jodian Henry', 2, true],
  [12, 'sasha', 'Sasha-Kay Morgan', 2, true],
];

/** Everyone added and ready to start. */
export function officeDraft(terms: Partial<Terms> = {}): Partner {
  const created = createPartner(
    { ...OFFICE_TERMS, ...terms },
    { id: 'marcia', name: 'Marcia Brown', halves: 2, slot: 10 },
    '2026-09-01T14:00:00Z',
  );
  return PEOPLE.reduce(
    (state, [slot, memberId, name, halves, hasApp]) =>
      step(
        state,
        BANKER,
        { type: 'add-member', memberId, name, halves, hasApp, slot, phone: '876-555-0100' },
        '2026-09-02T14:00:00Z',
      ),
    ok(created).state,
  );
}

export const officeStarted = (terms: Partial<Terms> = {}): Partner =>
  step(officeDraft(terms), BANKER, { type: 'start' }, '2026-09-20T14:00:00Z');

/** Records a throw, and has the banker confirm it unless it should stay pending. */
export function throwHand(
  state: Partner,
  memberId: string,
  period: number,
  paidOn: string,
  method: PayMethod = 'bank',
  confirm = true,
): Partner {
  const member = state.members.find((m) => m.id === memberId)!;
  const now = `${paidOn}T20:00:00Z`;
  const id = `t-${memberId}-${String(period)}`;
  const recorded = step(
    state,
    member.hasApp ? as(memberId) : BANKER,
    {
      type: 'record-throw',
      memberId,
      period,
      amountMinor: (state.terms.handMinor / 2) * member.halves,
      method,
      paidOn,
    },
    now,
    id,
  );
  return confirm && member.hasApp
    ? step(recorded, BANKER, { type: 'confirm-throw', throwId: id }, now)
    : recorded;
}

/** The sample board on 23 December 2026: period 4 of 12. */
export function officeDecember(): Partner {
  let state = officeStarted();
  for (const [period, month, day] of [
    [1, '2026-09', '30'],
    [2, '2026-10', '30'],
    [3, '2026-11', '30'],
  ] as const) {
    for (const { id } of state.members)
      if (!(id === 'rushane' && period === 3)) state = throwHand(state, id, period, `${month}-27`);
    const drawId = `d-${String(period)}`;
    const now = `${month}-${day}T15:15:00Z`;
    state = step(
      state,
      BANKER,
      {
        type: 'pay-draw',
        period,
        method: 'lynk',
        ...(period === 3 && { shortReason: 'Rushane has not thrown for November' }),
      },
      now,
      drawId,
    );
    const { memberId } = state.slots[period - 1]!.shares[0]!;
    const drawer = state.members.find((m) => m.id === memberId)!;
    state = step(
      state,
      drawer.hasApp ? as(memberId) : BANKER,
      { type: 'acknowledge-draw', drawId, memberId },
      now,
    );
  }
  for (const id of ['kemar', 'shanice', 'devon', 'kimone', 'marcia', 'jodian', 'sasha'])
    state = throwHand(state, id, 4, '2026-12-22');
  state = throwHand(state, 'pearl', 4, '2026-12-22', 'cash');
  state = throwHand(state, 'andre', 4, '2026-12-23', 'lynk', false);
  return throwHand(state, 'tashana', 4, '2026-12-23', 'cash', false);
}
