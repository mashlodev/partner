import { describe, expect, it } from 'vitest';
import { apply, createPartner } from './reducer';
import { schedule, validateSetup, validateTerms } from './setup';
import { ok } from './testing/ok';
import { BANKER, NOW, OFFICE_TERMS, as, officeDraft, step } from './testing/officePartner';
import type { Actor, EventBody, Partner, Terms } from './types';

const errorOf = (state: Partner, by: Actor, body: EventBody) => {
  const r = apply(state, { ...body, by, id: 'x' }, NOW);
  return 'error' in r ? r.error : null;
};
const owners = (s: Partner) => s.slots.map((slot) => slot.shares.map((x) => x.memberId).join('+'));
const small = (terms: Partial<Terms> = {}, halves = 2) =>
  ok(
    createPartner(
      { ...OFFICE_TERMS, nHands: 3, ...terms },
      { id: 'b', name: 'Banker', halves },
      NOW,
    ),
  ).state;
const add = (memberId: string, halves = 2, slot?: number): EventBody => ({
  type: 'add-member',
  memberId,
  name: memberId,
  halves,
  hasApp: true,
  ...(slot !== undefined && { slot }),
});

describe('validateTerms', () => {
  it('accepts the Office Partner terms', () => {
    expect(validateTerms(OFFICE_TERMS)).toEqual([]);
  });
  it.each<[Partial<Terms>, string, string]>([
    [{ name: '  ' }, 'NAME_REQUIRED', 'name'],
    [{ handMinor: 0 }, 'HAND_INVALID', 'handMinor'],
    [{ handMinor: 1_000_001 }, 'HAND_INVALID', 'handMinor'],
    [{ handMinor: 10.5 }, 'HAND_INVALID', 'handMinor'],
    [{ handMinor: 1_000_000_002 }, 'HAND_INVALID', 'handMinor'],
    [{ nHands: 1 }, 'HANDS_INVALID', 'nHands'],
    [{ nHands: 101 }, 'HANDS_INVALID', 'nHands'],
    [{ startDate: '2027-02-30' }, 'DATE_INVALID', 'startDate'],
    [{ dueDay: 0 }, 'DAY_INVALID', 'dueDay'],
    [{ drawDay: 32 }, 'DAY_INVALID', 'drawDay'],
    [{ graceDays: -1 }, 'GRACE_INVALID', 'graceDays'],
    [{ graceDays: 28 }, 'GRACE_INVALID', 'graceDays'],
    [{ fee: { kind: 'fixed', amountMinor: 0 } }, 'FEE_INVALID', 'fee'],
    [{ fee: { kind: 'fixed', amountMinor: 12_000_000 } }, 'FEE_INVALID', 'fee'],
    [{ fee: { kind: 'percent', basisPoints: 10_000 } }, 'FEE_INVALID', 'fee'],
    [{ lockedSlots: 13 }, 'LOCKED_SLOTS_INVALID', 'lockedSlots'],
    [{ defaultAfterDays: 0 }, 'THRESHOLD_INVALID', 'defaultAfterDays'],
  ])('refuses %j', (change, code, field) => {
    expect(validateTerms({ ...OFFICE_TERMS, ...change })).toEqual([{ code, field }]);
  });
  it('reports every problem at once, so the form can show them all', () => {
    expect(validateTerms({ ...OFFICE_TERMS, name: '', dueDay: 40 })).toHaveLength(2);
  });
});

describe('createPartner', () => {
  it('puts a banker who is throwing in slot 1', () => {
    expect(owners(small())).toEqual(['b', '', '']);
  });
  it('lets a banker hold no hands', () => {
    expect(owners(small({}, 0))).toEqual(['', '', '']);
  });
  it('refuses bad terms, a missing name and too many hands', () => {
    const banker = { id: 'b', name: 'B', halves: 2 };
    expect(createPartner({ ...OFFICE_TERMS, name: '' }, banker, NOW)).toEqual({
      error: { code: 'NAME_REQUIRED', field: 'name' },
    });
    expect(createPartner(OFFICE_TERMS, { ...banker, name: ' ' }, NOW)).toEqual({
      error: { code: 'NAME_REQUIRED', field: 'bankerName' },
    });
    expect(createPartner(OFFICE_TERMS, { ...banker, halves: 26 }, NOW)).toEqual({
      error: { code: 'NO_OPEN_SLOT', field: 'halves' },
    });
    expect(createPartner(OFFICE_TERMS, { ...banker, halves: 1.5 }, NOW)).toEqual({
      error: { code: 'HANDS_INVALID', field: 'halves' },
    });
  });
});

describe('validateSetup', () => {
  it('passes when every slot is full', () => {
    expect(validateSetup(officeDraft())).toEqual([]);
  });
  it('lists open slots and unpaired half hands', () => {
    const s = step(small(), BANKER, add('a', 1));
    expect(validateSetup(s)).toEqual([
      { code: 'HALF_UNPAIRED', field: 'slot-2' },
      { code: 'SLOT_OPEN', field: 'slot-3' },
    ]);
    expect(errorOf(s, BANKER, { type: 'start' })).toEqual({
      code: 'HALF_UNPAIRED',
      field: 'slot-2',
    });
  });
  it('needs the banker in slot 1 when the first draw is the fee', () => {
    const problems = validateSetup(officeDraft({ fee: { kind: 'first-draw' } }));
    expect(problems).toEqual([{ code: 'BANKER_NOT_FIRST', field: 'slot-1' }]);
  });
  it('finds members who are not trusted in slots that were locked later', () => {
    const s = officeDraft();
    const locked = step(s, BANKER, { type: 'update-terms', terms: { ...s.terms, lockedSlots: 2 } });
    expect(validateSetup(locked).map((e) => e.field)).toEqual(['slot-1', 'slot-2']);
  });
});

describe('setting up', () => {
  it('adds, pairs, moves and removes members', () => {
    let s = step(small(), BANKER, add('a', 1));
    s = step(s, BANKER, add('c', 1));
    expect(owners(s)).toEqual(['b', 'a', 'c']);
    s = step(s, BANKER, { type: 'pair-halves', from: 3, to: 2 });
    expect(owners(s)).toEqual(['b', 'a+c', '']);
    s = step(s, BANKER, { type: 'move-slot', from: 2, to: 1 });
    expect(owners(s)).toEqual(['a+c', 'b', '']);
    s = step(s, BANKER, { type: 'remove-member', memberId: 'a' });
    expect(owners(s)).toEqual(['c', 'b', '']);
    expect(s.members.map((m) => m.id)).toEqual(['b', 'c']);
  });
  it('explains what is wrong with a new member', () => {
    const s = small();
    expect(errorOf(s, BANKER, { ...add('a'), name: ' ' } as EventBody)).toEqual({
      code: 'NAME_REQUIRED',
      field: 'name',
    });
    expect(errorOf(s, BANKER, add('a', 0))).toEqual({ code: 'HANDS_INVALID', field: 'halves' });
    expect(errorOf(s, BANKER, add('b'))).toEqual({ code: 'ID_TAKEN', field: 'memberId' });
    expect(errorOf(s, BANKER, add('a', 2, 1))).toEqual({ code: 'SLOT_TAKEN', field: 'slot-1' });
  });
  it('never removes the banker or someone who is not there', () => {
    expect(errorOf(small(), BANKER, { type: 'remove-member', memberId: 'b' })?.code).toBe(
      'CANNOT_REMOVE_BANKER',
    );
    expect(errorOf(small(), BANKER, { type: 'remove-member', memberId: 'z' })?.code).toBe(
      'MEMBER_NOT_FOUND',
    );
  });
  it('gives a requester a slot only once the banker approves', () => {
    const ask: EventBody = {
      type: 'request-join',
      memberId: 'r',
      name: 'R',
      halves: 2,
      preferredPeriod: 3,
    };
    let s = step(small(), { role: 'guest' }, ask);
    expect(owners(s)).toEqual(['b', '', '']);
    expect(s.members[1]).toMatchObject({
      status: 'requested',
      addedBy: 'request',
      preferredPeriod: 3,
    });
    expect(errorOf(s, as('r'), { type: 'accept-terms', memberId: 'r' })?.code).toBe('NOT_ALLOWED');
    s = step(s, BANKER, { type: 'approve-join', memberId: 'r', slot: 3 });
    expect(owners(s)).toEqual(['b', '', 'r']);
    expect(errorOf(s, BANKER, { type: 'approve-join', memberId: 'r' })?.code).toBe(
      'MEMBER_NOT_FOUND',
    );
  });
  it('drops people still waiting for approval when the partner starts', () => {
    const s = step(
      officeDraft(),
      { role: 'guest' },
      { type: 'request-join', memberId: 'r', name: 'R', halves: 2 },
    );
    expect(step(s, BANKER, { type: 'start' }).members.some((m) => m.id === 'r')).toBe(false);
  });
  it('locks early slots until the banker vouches for someone, with a reason', () => {
    const s = step(small({ lockedSlots: 2 }), BANKER, add('a'));
    expect(owners(s)).toEqual(['b', '', 'a']);
    const move: EventBody = { type: 'move-slot', from: 3, to: 2 };
    expect(errorOf(s, BANKER, move)).toEqual({ code: 'SLOT_LOCKED', field: 'slot-2' });
    expect(errorOf(s, BANKER, { type: 'trust-member', memberId: 'a', reason: '' })?.code).toBe(
      'REASON_REQUIRED',
    );
    const vouched = step(s, BANKER, { type: 'trust-member', memberId: 'a', reason: 'My sister' });
    expect(owners(step(vouched, BANKER, move))).toEqual(['b', 'a', '']);
    expect(vouched.log.at(-1)).toMatchObject({
      type: 'trust-member',
      memberId: 'a',
      reason: 'My sister',
    });
  });
  it('trusts members who have completed a partner', () => {
    const s = small({ lockedSlots: 2 });
    expect(owners(step(s, BANKER, { ...add('a'), partnersCompleted: 1 } as EventBody))).toEqual([
      'b',
      'a',
      '',
    ]);
  });
  it('sorts by trust and by join date', () => {
    let s = step(small({ nHands: 4 }), BANKER, add('late'), '2026-12-22T10:00:00Z');
    s = step(
      s,
      BANKER,
      { ...add('early'), partnersCompleted: 2 } as EventBody,
      '2026-12-01T10:00:00Z',
    );
    expect(owners(step(s, BANKER, { type: 'sort-slots', order: 'trust' }))).toEqual([
      'b',
      'early',
      'late',
      '',
    ]);
    expect(owners(step(s, BANKER, { type: 'sort-slots', order: 'joined' }))).toEqual([
      'early',
      'late',
      'b',
      '',
    ]);
  });
  it('logs the ballot seed, so the draw can be checked', () => {
    const s = step(officeDraft(), BANKER, { type: 'ballot', pinned: [1], seed: 99 });
    expect(owners(s)[0]).toBe('kemar');
    expect(s.log.at(-1)).toMatchObject({ type: 'ballot', seed: 99 });
  });
  it('asks everyone to accept again when the terms change', () => {
    let s = step(officeDraft(), as('you'), { type: 'accept-terms', memberId: 'you' });
    expect(s.members.find((m) => m.id === 'you')?.termsAcceptedAt).toBe(NOW);
    s = step(s, BANKER, { type: 'update-terms', terms: { ...s.terms, graceDays: 5 } });
    expect(s.members.every((m) => m.termsAcceptedAt === undefined)).toBe(true);
  });
  it('checks new terms, and will not drop slots people hold', () => {
    const s = officeDraft();
    expect(
      errorOf(s, BANKER, { type: 'update-terms', terms: { ...s.terms, name: '' } })?.code,
    ).toBe('NAME_REQUIRED');
    expect(
      errorOf(s, BANKER, { type: 'update-terms', terms: { ...s.terms, nHands: 11 } })?.code,
    ).toBe('SLOTS_IN_USE');
  });
  it('locks the terms, members and order once started', () => {
    const s = step(officeDraft(), BANKER, { type: 'start' });
    expect(errorOf(s, BANKER, { type: 'update-terms', terms: s.terms })).toEqual({
      code: 'WRONG_STATUS',
      field: 'status',
    });
    expect(errorOf(s, BANKER, { type: 'move-slot', from: 1, to: 2 })?.code).toBe('WRONG_STATUS');
    expect(errorOf(s, BANKER, { type: 'cancel', reason: 'x' })?.code).toBe('WRONG_STATUS');
  });
  it('can be cancelled before it starts, with a reason', () => {
    expect(errorOf(small(), BANKER, { type: 'cancel', reason: ' ' })?.code).toBe('REASON_REQUIRED');
    expect(step(small(), BANKER, { type: 'cancel', reason: 'Not enough people' }).status).toBe(
      'cancelled',
    );
  });
  it('is only for the banker', () => {
    expect(errorOf(small(), as('b'), { type: 'start' })).toEqual({
      code: 'NOT_ALLOWED',
      field: 'by',
    });
    expect(
      errorOf(officeDraft(), as('you'), { type: 'accept-terms', memberId: 'kemar' })?.code,
    ).toBe('NOT_ALLOWED');
  });
});

describe('schedule', () => {
  it('shows who draws when, and what they get after the fee', () => {
    const s = officeDraft({ fee: { kind: 'percent', basisPoints: 200 } });
    const rows = schedule(s);
    expect(rows).toHaveLength(12);
    expect(rows[4]).toEqual({
      period: 5,
      dueDate: '2027-01-28',
      drawDate: '2027-01-30',
      potMinor: 12_000_000,
      feeMinor: 240_000,
      netMinor: 11_760_000,
      payouts: [
        { memberId: 'tashana', amountMinor: 5_880_000 },
        { memberId: 'odane', amountMinor: 5_880_000 },
      ],
    });
  });
});
