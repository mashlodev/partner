import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { apply, createPartner } from './reducer';
import { memberStatus, periodSummary, reconcile } from './status';
import { anyFee } from './testing/arbitraries';
import { ok } from './testing/ok';
import {
  BANKER,
  NOW,
  OFFICE_TERMS,
  TODAY,
  as,
  officeDecember,
  officeDraft,
  officeStarted,
  step,
  throwHand,
} from './testing/officePartner';
import type { Actor, Event, EventBody, Partner } from './types';

const december = officeDecember();
const errorOf = (state: Partner, by: Actor, body: EventBody, now = NOW) => {
  const r = apply(state, { ...body, by, id: 'x' }, now);
  return 'error' in r ? r.error : null;
};
const myThrow = (
  change: Partial<Extract<EventBody, { type: 'record-throw' }>> = {},
): EventBody => ({
  type: 'record-throw',
  memberId: 'you',
  period: 4,
  amountMinor: 1_000_000,
  method: 'bank',
  paidOn: TODAY,
  ...change,
});

describe('recording a throw', () => {
  it('waits for the banker when a member records it', () => {
    const s = step(december, as('you'), myThrow({ ref: 'BNS-1' }), NOW, 't1');
    expect(s.throws.at(-1)).toMatchObject({
      id: 't1',
      status: 'pending',
      enteredBy: 'member',
      ref: 'BNS-1',
    });
  });
  it('is confirmed at once when the banker records it, and shows who entered it', () => {
    const s = step(december, BANKER, myThrow({ method: 'cash' }));
    expect(s.throws.at(-1)).toMatchObject({
      status: 'confirmed',
      enteredBy: 'banker',
      decidedAt: NOW,
    });
  });
  it('records the same event only once', () => {
    const event: Event = { ...myThrow(), by: as('you'), id: 'same' };
    const once = ok(apply(december, event, NOW)).state;
    expect(ok(apply(once, event, NOW)).state).toBe(once);
  });
  it.each<[string, EventBody, string, string]>([
    ['nothing', myThrow({ amountMinor: 0 }), 'AMOUNT_INVALID', 'amountMinor'],
    ['part of a cent', myThrow({ amountMinor: 0.5 }), 'AMOUNT_INVALID', 'amountMinor'],
    ['more than the hand', myThrow({ amountMinor: 1_000_001 }), 'AMOUNT_TOO_HIGH', 'amountMinor'],
    ['a bad date', myThrow({ paidOn: 'today' }), 'DATE_INVALID', 'paidOn'],
    ['a future date', myThrow({ paidOn: '2026-12-24' }), 'DATE_IN_FUTURE', 'paidOn'],
    ['a period not open yet', myThrow({ period: 5 }), 'PERIOD_NOT_OPEN', 'period'],
    ['period 0', myThrow({ period: 0 }), 'PERIOD_NOT_OPEN', 'period'],
    ['a month already thrown', myThrow({ period: 3 }), 'ALREADY_THROWN', 'period'],
  ])('refuses %s', (_, body, code, field) => {
    expect(errorOf(december, as('you'), body)).toEqual({ code, field });
  });
  it('uses the date in Jamaica, not UTC', () => {
    expect(
      errorOf(december, as('you'), myThrow({ paidOn: '2026-12-24' }), '2026-12-24T03:00:00Z')?.code,
    ).toBe('DATE_IN_FUTURE');
  });
  it('refuses a member recording for someone else, and unknown members', () => {
    expect(errorOf(december, as('kemar'), myThrow())?.code).toBe('NOT_ALLOWED');
    expect(errorOf(december, { role: 'guest' }, myThrow())?.code).toBe('NOT_ALLOWED');
    expect(errorOf(december, BANKER, myThrow({ memberId: 'z' }))?.code).toBe('MEMBER_NOT_FOUND');
  });
  it('refuses a throw from an exempt last drawer', () => {
    const s = officeStarted({ lastDrawerExempt: true });
    expect(
      errorOf(s, BANKER, myThrow({ memberId: 'sasha', period: 12 }), '2027-08-20T12:00:00Z')?.code,
    ).toBe('NOTHING_OWED');
  });
});

describe('confirming, rejecting and reversing', () => {
  it('confirms a pending throw once', () => {
    const s = step(december, BANKER, { type: 'confirm-throw', throwId: 't-andre-4' });
    expect(memberStatus(s, 'andre', 4, TODAY)).toBe('paid');
    expect(errorOf(s, BANKER, { type: 'confirm-throw', throwId: 't-andre-4' })?.code).toBe(
      'THROW_NOT_PENDING',
    );
    expect(errorOf(s, BANKER, { type: 'confirm-throw', throwId: 'z' })?.code).toBe(
      'THROW_NOT_FOUND',
    );
  });
  it('rejects with a reason, and the member can record it again', () => {
    expect(
      errorOf(december, BANKER, { type: 'reject-throw', throwId: 't-andre-4', reason: '' }),
    ).toEqual({ code: 'REASON_REQUIRED', field: 'reason' });
    const s = step(december, BANKER, {
      type: 'reject-throw',
      throwId: 't-andre-4',
      reason: 'Not in my Lynk',
    });
    expect(memberStatus(s, 'andre', 4, TODAY)).toBe('due');
    expect(errorOf(s, as('andre'), myThrow({ memberId: 'andre' }))).toBeNull();
  });
  it('never edits a confirmed throw: a reversal is a new record (BR-9)', () => {
    const before = december.throws.find((t) => t.id === 't-kemar-4');
    expect(
      errorOf(december, BANKER, { type: 'reject-throw', throwId: 't-kemar-4', reason: 'x' })?.code,
    ).toBe('THROW_NOT_PENDING');
    const s = step(december, BANKER, {
      type: 'reverse-throw',
      throwId: 't-kemar-4',
      reason: 'Wrong member',
    });
    expect(s.throws.find((t) => t.id === 't-kemar-4')).toBe(before);
    expect(s.reversals).toMatchObject([{ targetId: 't-kemar-4', reason: 'Wrong member' }]);
    expect(memberStatus(s, 'kemar', 4, TODAY)).toBe('due');
    expect(
      errorOf(s, BANKER, { type: 'reverse-throw', throwId: 't-kemar-4', reason: 'x' })?.code,
    ).toBe('ALREADY_REVERSED');
    expect(
      errorOf(s, BANKER, { type: 'reverse-throw', throwId: 't-andre-4', reason: 'x' })?.code,
    ).toBe('THROW_NOT_CONFIRMED');
    expect(errorOf(s, BANKER, { type: 'reverse-throw', throwId: 'z', reason: 'x' })?.code).toBe(
      'THROW_NOT_FOUND',
    );
  });
  it('will not reverse a throw whose pot was already paid out', () => {
    expect(
      errorOf(december, BANKER, { type: 'reverse-throw', throwId: 't-kemar-1', reason: 'x' })?.code,
    ).toBe('DRAW_ALREADY_PAID');
  });
  it('leaves members out of it', () => {
    expect(
      errorOf(december, as('andre'), { type: 'confirm-throw', throwId: 't-andre-4' })?.code,
    ).toBe('NOT_ALLOWED');
  });
});

const pay = (period: number, shortReason?: string): EventBody => ({
  type: 'pay-draw',
  period,
  method: 'lynk',
  ...(shortReason && { shortReason }),
});

describe('paying a draw', () => {
  const full = ['you', 'odane', 'rushane'].reduce(
    (s, id) => throwHand(s, id, 4, TODAY),
    ['t-andre-4', 't-tashana-4'].reduce(
      (s, throwId) => step(s, BANKER, { type: 'confirm-throw', throwId }),
      december,
    ),
  );
  it('pays the whole pot to the drawer', () => {
    const s = step(full, BANKER, pay(4), NOW, 'd-4');
    expect(s.draws.at(-1)).toMatchObject({
      period: 4,
      grossMinor: 12_000_000,
      feeMinor: 0,
      payouts: [{ memberId: 'andre', amountMinor: 12_000_000 }],
    });
    expect(errorOf(s, BANKER, pay(4))?.code).toBe('NOTHING_TO_PAY');
  });
  it('needs a reason when the pot is short', () => {
    expect(errorOf(december, BANKER, pay(4))).toEqual({ code: 'POT_SHORT', field: 'shortReason' });
    expect(errorOf(december, BANKER, pay(4, ' '))?.code).toBe('POT_SHORT');
    expect(step(december, BANKER, pay(4, 'Andre needs it')).draws.at(-1)).toMatchObject({
      grossMinor: 8_000_000,
      shortReason: 'Andre needs it',
    });
  });
  it('tops up the drawer when a late throw comes in', () => {
    const s = step(throwHand(december, 'rushane', 3, TODAY), BANKER, pay(3));
    expect(s.draws.at(-1)).toMatchObject({
      grossMinor: 1_000_000,
      payouts: [{ memberId: 'shanice', amountMinor: 1_000_000 }],
    });
    expect(reconcile(s).ok).toBe(true);
  });
  it('refuses periods that are not open and pots with nothing in them', () => {
    expect(errorOf(december, BANKER, pay(5))?.code).toBe('PERIOD_NOT_OPEN');
    expect(errorOf(officeStarted(), BANKER, pay(1))?.code).toBe('NOTHING_TO_PAY');
  });
  it('is confirmed by the drawer, or by the banker for someone with no app', () => {
    const s = step(full, BANKER, pay(4), NOW, 'd-4');
    const ack = (memberId: string): EventBody => ({
      type: 'acknowledge-draw',
      drawId: 'd-4',
      memberId,
    });
    expect(errorOf(s, BANKER, ack('andre'))?.code).toBe('NOT_ALLOWED');
    expect(errorOf(s, as('kemar'), ack('kemar'))?.code).toBe('DRAW_NOT_FOUND');
    expect(errorOf(s, as('kemar'), { ...ack('kemar'), drawId: 'z' } as EventBody)?.code).toBe(
      'DRAW_NOT_FOUND',
    );
    const done = step(s, as('andre'), ack('andre'));
    expect(done.draws.at(-1)?.payouts[0]?.acknowledgedAt).toBe(NOW);
    expect(errorOf(done, as('andre'), ack('andre'))?.code).toBe('ALREADY_ACKNOWLEDGED');
    expect(december.draws[1]?.payouts[0]).toMatchObject({ memberId: 'pearl' });
    expect(december.draws[1]?.payouts[0]?.acknowledgedAt).toBeDefined();
  });
  it('can be disputed, then reversed with a reason and paid again', () => {
    let s = step(full, BANKER, pay(4), NOW, 'd-4');
    s = step(s, as('andre'), {
      type: 'dispute-draw',
      drawId: 'd-4',
      memberId: 'andre',
      reason: 'Nothing came',
    });
    expect(s.draws.at(-1)?.payouts[0]?.problem).toBe('Nothing came');
    expect(errorOf(s, BANKER, { type: 'reverse-draw', drawId: 'd-4', reason: '' })?.code).toBe(
      'REASON_REQUIRED',
    );
    expect(errorOf(s, BANKER, { type: 'reverse-draw', drawId: 'z', reason: 'x' })?.code).toBe(
      'DRAW_NOT_FOUND',
    );
    s = step(s, BANKER, { type: 'reverse-draw', drawId: 'd-4', reason: 'Wrong number' });
    expect(errorOf(s, BANKER, { type: 'reverse-draw', drawId: 'd-4', reason: 'x' })?.code).toBe(
      'ALREADY_REVERSED',
    );
    expect(
      errorOf(s, as('andre'), { type: 'acknowledge-draw', drawId: 'd-4', memberId: 'andre' })?.code,
    ).toBe('ALREADY_REVERSED');
    expect(step(s, BANKER, pay(4)).draws.at(-1)?.grossMinor).toBe(12_000_000);
  });
});

describe('swapping draws', () => {
  const ask = (slots: [number, number], memberId = 'you'): EventBody => ({
    type: 'request-swap',
    memberId,
    slots,
    reason: 'Car repairs',
  });
  it('needs the other member to agree, then the banker to approve', () => {
    let s = step(december, as('you'), ask([7, 6]), NOW, 's1');
    expect(errorOf(s, BANKER, { type: 'approve-swap', swapId: 's1' })?.code).toBe(
      'SWAP_NOT_AGREED',
    );
    expect(
      errorOf(s, as('kemar'), { type: 'agree-swap', swapId: 's1', memberId: 'kemar' })?.code,
    ).toBe('NOT_ALLOWED');
    s = step(s, as('devon'), { type: 'agree-swap', swapId: 's1', memberId: 'devon' });
    s = step(s, BANKER, { type: 'approve-swap', swapId: 's1' });
    expect([s.slots[5], s.slots[6]].map((x) => x?.shares[0]?.memberId)).toEqual(['you', 'devon']);
    expect(errorOf(s, BANKER, { type: 'approve-swap', swapId: 's1' })?.code).toBe('SWAP_CLOSED');
    expect(s.log.at(-1)).toMatchObject({ type: 'approve-swap', slots: [7, 6] });
  });
  it('needs both owners of a shared slot to agree', () => {
    let s = step(december, as('you'), ask([7, 5]), NOW, 's1');
    s = step(s, as('tashana'), { type: 'agree-swap', swapId: 's1', memberId: 'tashana' });
    expect(errorOf(s, BANKER, { type: 'approve-swap', swapId: 's1' })?.code).toBe(
      'SWAP_NOT_AGREED',
    );
    s = step(s, as('odane'), { type: 'agree-swap', swapId: 's1', memberId: 'odane' });
    expect(step(s, BANKER, { type: 'approve-swap', swapId: 's1' }).slots[6]?.shares).toHaveLength(
      2,
    );
  });
  it('can be declined by the other member', () => {
    const s = step(step(december, as('you'), ask([7, 6]), NOW, 's1'), as('devon'), {
      type: 'decline-swap',
      swapId: 's1',
    });
    expect(s.swaps[0]?.status).toBe('declined');
    expect(
      errorOf(s, as('devon'), { type: 'agree-swap', swapId: 's1', memberId: 'devon' })?.code,
    ).toBe('SWAP_CLOSED');
    const other = step(december, as('you'), ask([7, 6]), NOW, 's1');
    expect(errorOf(other, as('kemar'), { type: 'decline-swap', swapId: 's1' })?.code).toBe(
      'NOT_ALLOWED',
    );
  });
  it.each<[string, [number, number], string]>([
    ['a slot that has drawn', [7, 1], 'SLOT_ALREADY_DRAWN'],
    ['a slot that is not yours', [8, 6], 'NOT_ALLOWED'],
    ['your own slot', [7, 7], 'SLOT_TAKEN'],
    ['a slot that does not exist', [7, 13], 'SLOT_NOT_FOUND'],
  ])('refuses %s', (_, slots, code) => {
    expect(errorOf(december, as('you'), ask(slots))?.code).toBe(code);
  });
  it('needs a reason, and a request that exists', () => {
    expect(errorOf(december, as('you'), { ...ask([7, 6]), reason: '' } as EventBody)?.code).toBe(
      'REASON_REQUIRED',
    );
    expect(errorOf(december, BANKER, { type: 'approve-swap', swapId: 'z' })?.code).toBe(
      'SWAP_NOT_FOUND',
    );
  });
  it('will not go through if a slot drew while it was waiting', () => {
    let s = step(december, as('andre'), ask([4, 6], 'andre'), NOW, 's1');
    s = step(s, as('devon'), { type: 'agree-swap', swapId: 's1', memberId: 'devon' });
    s = step(s, BANKER, pay(4, 'Going out early'));
    expect(errorOf(s, BANKER, { type: 'approve-swap', swapId: 's1' })?.code).toBe(
      'SLOT_ALREADY_DRAWN',
    );
  });
  it('will not change who is exempt after final throws have come in', () => {
    const last = '2027-08-20T12:00:00Z';
    let s = officeStarted({ lastDrawerExempt: true });
    s = step(s, BANKER, myThrow({ memberId: 'jodian', period: 12 }), last);
    s = step(s, as('jodian'), ask([11, 12], 'jodian'), last, 's1');
    s = step(s, as('sasha'), { type: 'agree-swap', swapId: 's1', memberId: 'sasha' }, last);
    expect(errorOf(s, BANKER, { type: 'approve-swap', swapId: 's1' }, last)?.code).toBe(
      'SWAP_CLOSED',
    );
  });
});

describe('late members', () => {
  const replace = (oldMemberId: string): EventBody => ({
    type: 'replace-member',
    oldMemberId,
    memberId: 'nadine',
    name: 'Nadine Cole',
    hasApp: true,
    reason: 'Left the job',
  });
  it('replaces someone who has not drawn: the new member takes the slot and future throws', () => {
    const s = step(december, BANKER, replace('rushane'));
    expect(s.slots[8]?.shares).toEqual([{ memberId: 'nadine', halves: 2 }]);
    expect(memberStatus(s, 'nadine', 3, TODAY)).toBe('none');
    expect(memberStatus(s, 'nadine', 4, TODAY)).toBe('due');
    expect(memberStatus(s, 'rushane', 3, TODAY)).toBe('late');
    expect(memberStatus(s, 'rushane', 4, TODAY)).toBe('none');
    expect(periodSummary(s, 4, TODAY).unpaidMinor).toBe(2_500_000);
    expect(reconcile(s).ok).toBe(true);
  });
  it('never removes a member without a replacement once the partner has started', () => {
    const remove: EventBody = { type: 'remove-member', memberId: 'rushane' };
    expect(errorOf(officeDraft(), BANKER, remove)).toBeNull();
    for (const s of [december, step(december, BANKER, { type: 'pause', reason: 'Holiday' })])
      expect(errorOf(s, BANKER, remove)?.code).toBe('WRONG_STATUS');
  });
  it('starts the new member next month when this month is already thrown', () => {
    const s = step(december, BANKER, replace('devon'));
    expect(memberStatus(s, 'devon', 4, TODAY)).toBe('paid');
    expect(memberStatus(s, 'nadine', 4, TODAY)).toBe('none');
    expect(s.members.at(-1)?.fromPeriod).toBe(5);
  });
  it('refuses to replace someone who has drawn, the banker, or someone already replaced', () => {
    expect(errorOf(december, BANKER, replace('kemar'))?.code).toBe('MEMBER_HAS_DRAWN');
    expect(errorOf(december, BANKER, replace('marcia'))?.code).toBe('CANNOT_REMOVE_BANKER');
    expect(
      errorOf(december, BANKER, { ...replace('devon'), memberId: 'kemar' } as EventBody)?.code,
    ).toBe('ID_TAKEN');
    expect(errorOf(december, BANKER, { ...replace('devon'), name: '' } as EventBody)?.code).toBe(
      'NAME_REQUIRED',
    );
    const s = step(december, BANKER, replace('devon'));
    expect(errorOf(s, BANKER, { ...replace('devon'), memberId: 'n2' } as EventBody)?.code).toBe(
      'MEMBER_NOT_FOUND',
    );
  });
  it.each([true, false])(
    'refuses once the last month is paid: nothing is left for a newcomer to throw (exempt: %s)',
    (lastDrawerExempt) => {
      const started = officeStarted();
      const last = started.terms.nHands;
      const s = { ...started, terms: { ...started.terms, lastDrawerExempt } };
      const inLastMonth = '2027-08-20T12:00:00Z';
      // Someone who still throws in the last month, even when its drawer does not.
      const member = s.members.find(
        (m) => !m.isBanker && !s.slots[last - 1]?.shares.some((x) => x.memberId === m.id),
      )!;
      const swap = replace(member.id);
      expect(errorOf(s, BANKER, swap, inLastMonth)).toBeNull();
      const paid = step(
        s,
        BANKER,
        {
          type: 'record-throw',
          memberId: member.id,
          period: last,
          amountMinor: (s.terms.handMinor / 2) * member.halves,
          method: 'cash',
          paidOn: '2027-08-20',
        },
        inLastMonth,
      );
      expect(errorOf(paid, BANKER, swap, inLastMonth)).toEqual({
        code: 'NOTHING_OWED',
        field: 'oldMemberId',
      });
    },
  );
  it('marks a default only with a reason', () => {
    expect(
      errorOf(december, BANKER, { type: 'mark-default', memberId: 'rushane', reason: '' })?.code,
    ).toBe('REASON_REQUIRED');
    expect(
      errorOf(december, BANKER, { type: 'mark-default', memberId: 'z', reason: 'x' })?.code,
    ).toBe('MEMBER_NOT_FOUND');
  });
});

describe('pausing and finishing', () => {
  it('stops throws until it is resumed', () => {
    const s = step(december, BANKER, { type: 'pause', reason: 'Hurricane' });
    expect(errorOf(s, as('you'), myThrow())).toEqual({ code: 'WRONG_STATUS', field: 'status' });
    expect(errorOf(step(s, BANKER, { type: 'resume' }), as('you'), myThrow())).toBeNull();
    expect(errorOf(december, BANKER, { type: 'resume' })?.code).toBe('WRONG_STATUS');
    expect(errorOf(december, BANKER, { type: 'pause', reason: '' })?.code).toBe('REASON_REQUIRED');
  });
  it('completes when the last draw is paid, and still takes late throws', () => {
    const now = '2027-08-30T12:00:00Z';
    let s = officeStarted();
    for (let period = 1; period <= 12; period++) {
      for (const { id } of s.members)
        if (!(id === 'kemar' && period === 12))
          s = step(
            s,
            BANKER,
            myThrow({
              memberId: id,
              period,
              amountMinor: id === 'tashana' || id === 'odane' ? 500_000 : 1_000_000,
            }),
            now,
          );
      expect(s.status).toBe('active');
      s = step(
        s,
        BANKER,
        pay(period, period === 12 ? 'Kemar has not thrown' : undefined),
        now,
        `d${String(period)}`,
      );
    }
    expect(s.status).toBe('completed');
    s = step(s, BANKER, myThrow({ memberId: 'kemar', period: 12 }), now);
    s = step(s, BANKER, pay(12), now);
    expect(reconcile(s)).toEqual({ ok: true, heldMinor: 0, problems: [] });
    expect(
      step(s, BANKER, { type: 'reverse-draw', drawId: 'd1', reason: 'Typo' }, now).status,
    ).toBe('active');
  });
});

describe('the log', () => {
  it('names the member, period and amount behind a decision', () => {
    const s = step(december, BANKER, { type: 'confirm-throw', throwId: 't-andre-4' });
    expect(s.log.at(-1)).toMatchObject({
      type: 'confirm-throw',
      memberId: 'andre',
      period: 4,
      amountMinor: 1_000_000,
      by: BANKER,
      at: NOW,
    });
  });
  it('never holds phone numbers', () => {
    expect(JSON.stringify(december.members)).toContain('876-555-0100');
    expect(JSON.stringify(december.log)).not.toContain('876-555');
  });
});

/** Stops anything from changing a state in place. */
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
}

describe('any sequence of events', () => {
  const nat = fc.nat(1000);
  const anyStep = fc.record({ kind: nat, a: nat, b: nat, c: nat, days: fc.nat(9) });
  const anyGroup = fc.array(fc.constantFrom('whole', 'pair', 'one-and-half'), {
    minLength: 1,
    maxLength: 4,
  });
  const pick = <T>(list: readonly T[], n: number): T | undefined =>
    list[n % Math.max(1, list.length)];

  function start(
    groups: string[],
    fee: typeof OFFICE_TERMS.fee,
    lastDrawerExempt: boolean,
  ): Partner {
    const hands = groups.flatMap((g) =>
      g === 'whole' ? [[2]] : g === 'pair' ? [[1, 1]] : [[3, 1]],
    );
    const nHands = 1 + hands.flat().reduce((x, y) => x + y, 0) / 2;
    // An odd number of cents per half hand, to make rounding matter.
    const terms = { ...OFFICE_TERMS, handMinor: 1_000_002, nHands, fee, lastDrawerExempt };
    let s = ok(createPartner(terms, { id: 'm0', name: 'Banker', halves: 2 }, NOW)).state;
    let n = 0;
    for (const group of hands) {
      // The second member of a pair asks for the slot holding the first one's half.
      let slot: number | undefined;
      for (const halves of group) {
        const memberId = `m${String(++n)}`;
        const hasApp = n % 3 !== 0;
        s = step(s, BANKER, {
          type: 'add-member',
          memberId,
          name: memberId,
          halves,
          hasApp,
          ...(slot !== undefined && { slot }),
        });
        slot = s.slots.find((x) => x.shares.length === 1 && x.shares[0]?.halves === 1)?.position;
      }
    }
    return step(s, BANKER, { type: 'start' });
  }

  function toBody(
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
    ];
    return pick(all, kind)!;
  }

  it('always reconciles, never edits a confirmed throw and never changes who holds how many hands', async () => {
    const accepted = new Map<string, number>();
    await fc.assert(
      fc.property(
        anyGroup,
        anyFee,
        fc.boolean(),
        fc.array(anyStep, { minLength: 20, maxLength: 90 }),
        (groups, fee, exempt, steps) => {
          let s = freeze(start(groups, fee, exempt));
          const slotHands = s.slots.map((x) => x.shares.reduce((n, y) => n + y.halves, 0));
          let day = 0;
          steps.forEach((choice, i) => {
            day += choice.days;
            const now = new Date(Date.UTC(2026, 8, 25, 12) + day * 86_400_000).toISOString();
            const body = toBody(s, choice, now.slice(0, 10));
            const self = 'memberId' in body && choice.c % 2 === 1 ? as(body.memberId) : BANKER;
            const result = apply(s, { ...body, by: self, id: `r${String(i)}` }, now);
            if ('error' in result) return;
            accepted.set(body.type, (accepted.get(body.type) ?? 0) + 1);
            const next = freeze(result.state);
            expect(reconcile(next).problems).toEqual([]);
            for (const t of s.throws)
              if (t.status === 'confirmed') expect(next.throws).toContain(t);
            expect(next.log.slice(0, s.log.length)).toEqual(s.log);
            expect(next.slots.map((x) => x.shares.reduce((n, y) => n + y.halves, 0))).toEqual(
              slotHands,
            );
            s = next;
          });
        },
      ),
      { numRuns: 300 },
    );
    // The property means little if some kind of event was never accepted.
    for (const type of [
      'record-throw',
      'confirm-throw',
      'reject-throw',
      'reverse-throw',
      'pay-draw',
      'acknowledge-draw',
      'dispute-draw',
      'reverse-draw',
      'request-swap',
      'agree-swap',
      'approve-swap',
      'decline-swap',
      'mark-default',
      'replace-member',
      'pause',
      'resume',
    ])
      expect(accepted.get(type) ?? 0, type).toBeGreaterThan(0);
  });
});

it('officeDraft is untouched by later events', () => {
  const draft = freeze(officeDraft());
  expect(step(draft, BANKER, { type: 'start' }).status).toBe('active');
  expect(draft.status).toBe('draft');
});
