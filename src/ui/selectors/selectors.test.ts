import { describe, expect, it } from 'vitest';
import {
  BANKER,
  NOW,
  TODAY,
  as,
  officeDecember,
  officeDraft,
  step,
  throwHand,
} from '../../core/sample/officePartner';
import { ok } from '../../core/sample/ok';
import type { Partner } from '../../core/types';
import type { Board } from '../../shell/dataPort';
import { demoServer } from '../../shell/demo';
import { activityDays } from './activity';
import {
  canEditMember,
  canEditTerms,
  canReorder,
  daysPreview,
  fixedRows,
  isReordered,
  orderNow,
  orderRows,
  slotsKey,
  tryMove,
} from './edit';
import { mainBoard, searchPartners } from './home';
import { memberView } from './member';
import {
  boardRows,
  boardStats,
  filterRows,
  myDraw,
  nextThrow,
  payoutView,
  potView,
  progressOf,
  runsText,
  scheduleHighlights,
  scheduleItems,
  thrownSoFar,
} from './partner';
import { drawReceipt, payoutToAnswer, throwReceipt } from './receipt';
import {
  mustAcceptTerms,
  newDraft,
  openSwaps,
  reviewOf,
  setupRows,
  suggestedSlot,
  swapChoices,
  withChanges,
} from './setup';

const seen = (partner: Partner, memberId?: string): Board => ({
  partnerCode: 'OFC4M8T',
  viewer: memberId === undefined ? { role: 'banker' } : { role: 'member', memberId },
  partner,
  codes: [],
  keyRequests: [],
  hasSpareKey: false,
});
const december = officeDecember();
const mine = seen(december, 'you');
const marcias = seen(december);

describe('a member’s screens', () => {
  it('shows the next throw as Home does in the design', () => {
    expect(nextThrow(december, 'you', TODAY)).toMatchObject({
      amountMinor: 1_000_000,
      month: 'December',
      dueText: 'Due Mon 28 Dec · 5 days left',
      status: 'due',
    });
    expect(thrownSoFar(december, 'you')).toEqual({ minor: 3_000_000, months: 3 });
    expect(myDraw(december, 'you')).toMatchObject({ position: 7, amountMinor: 12_000_000 });
  });

  it('asks for the oldest missed month first, and for nothing once a throw is sent', () => {
    expect(nextThrow(december, 'rushane', TODAY)).toMatchObject({
      month: 'November',
      status: 'late',
    });
    expect(nextThrow(december, 'andre', TODAY)).toBeNull();
    expect(nextThrow(officeDraft(), 'you', TODAY)).toBeNull();
  });

  it('counts down to the due date in words', () => {
    const on = (today: string) => nextThrow(december, 'you', today)?.dueText;
    expect(on('2026-12-27')).toBe('Due Mon 28 Dec · 1 day left');
    expect(on('2026-12-28')).toBe('Due today, Mon 28 Dec');
    expect(on('2026-12-30')).toBe('Was due Mon 28 Dec · 2 days ago');
  });

  it('describes the run and the draw schedule as the detail screen does', () => {
    expect(runsText(december.terms)).toBe('Sep 2026 – Aug 2027');
    expect(progressOf(december, TODAY)).toMatchObject({ text: 'Period 4 of 12', left: '8 to go' });
    const rows = scheduleHighlights(scheduleItems(mine, TODAY));
    expect(rows.map((r) => [r.position, r.names, r.meta, r.amount, r.state])).toEqual([
      [4, 'Andre Thompson', 'Dec 2026 · Wed 30 Dec', 'J$120,000', 'Next'],
      [
        5,
        'Tashana Reid + Odane Grant',
        'Jan 2027 · shared slot, ½ + ½',
        'J$60,000 each',
        'Upcoming',
      ],
      [7, 'You', 'Mar 2027 · Tue 30 Mar', 'J$120,000', 'Your draw'],
    ]);
  });

  it('shows what a slot was actually paid once it has drawn, not what was planned', () => {
    // November went out J$10,000 short.
    expect(scheduleItems(mine, TODAY)[2]).toMatchObject({ amount: 'J$110,000', state: 'Drawn' });
    const shanice = december.slots[2]?.shares[0]?.memberId ?? '';
    expect(myDraw(december, shanice)?.amountMinor).toBe(11_000_000);
  });

  it('offers only slots that have not drawn for a swap', () => {
    const choices = swapChoices(mine, 7);
    expect(choices.map((c) => c.value)).toEqual(['4', '5', '6', '8', '9', '10', '11', '12']);
    expect(choices[2]).toEqual({
      value: '6',
      title: 'Devon Edwards · slot 06',
      description: 'Sun 28 Feb 2027 · you’d draw a month earlier',
    });
  });

  it('moves a swap from the other member to the banker', () => {
    const asked = step(
      december,
      as('devon'),
      {
        type: 'request-swap',
        memberId: 'devon',
        slots: [6, 7],
        reason: 'Car repairs',
      },
      NOW,
      'swap',
    );
    expect(openSwaps(seen(asked, 'you'))[0]).toMatchObject({
      action: 'agree',
      reason: 'Car repairs',
    });
    expect(openSwaps(seen(asked, 'devon'))[0]?.action).toBe('wait');
    expect(openSwaps(seen(asked, 'kemar'))).toEqual([]);
    const agreed = step(asked, as('you'), { type: 'agree-swap', swapId: 'swap', memberId: 'you' });
    expect(openSwaps(seen(agreed))[0]?.action).toBe('approve');
  });
});

describe('the board', () => {
  it('adds up as the design does', () => {
    const pot = potView(december, 4, TODAY);
    expect(pot).toMatchObject({ confirmed: 'J$80,000', pot: 'J$120,000', isComplete: false });
    expect(pot.parts.map((p) => p.label)).toEqual([
      'Confirmed J$80k',
      'To confirm J$15k',
      'Not thrown J$25k',
    ]);
    expect(pot.parts.reduce((n, p) => n + p.percent, 0)).toBeCloseTo(100);
  });

  it('puts what needs the banker first, and says when an earlier month is still owed', () => {
    const rows = boardRows(marcias, 4, TODAY);
    expect(rows).toHaveLength(13);
    expect(rows.slice(0, 3).map((r) => [r.name, r.meta, r.status])).toEqual([
      ['Andre Thompson', '1 hand · Lynk · 23 Dec', 'pending'],
      ['Tashana Reid', '½ hand · Cash · 23 Dec', 'pending'],
      ['Rushane Clarke', '1 hand · November still owed', 'late'],
    ]);
    expect(rows.find((r) => r.memberId === 'marcia')?.name).toBe('You');
  });

  it('filters by status and name', () => {
    const rows = boardRows(marcias, 4, TODAY);
    expect(filterRows(rows, 'unpaid', '').map((r) => r.memberId)).toEqual([
      'rushane',
      'odane',
      'you',
    ]);
    expect(filterRows(rows, 'paid', '')).toHaveLength(8);
    expect(filterRows(rows, 'all', ' dev ').map((r) => r.memberId)).toEqual(['devon']);
  });
});

describe('paying a draw', () => {
  it('shows this month’s pot as short until every throw is confirmed', () => {
    expect(payoutView(marcias, TODAY)).toMatchObject({
      period: 4,
      names: 'Andre Thompson',
      confirmedCount: '8 of 13',
      grossMinor: 8_000_000,
      isShort: true,
      isTopUp: false,
    });
  });

  it('offers a top-up when a late throw comes in for a draw that went out short', () => {
    const paid = throwHand(december, 'rushane', 3, '2026-12-23');
    expect(payoutView(seen(paid), TODAY)).toMatchObject({
      period: 3,
      names: 'Shanice Campbell',
      grossMinor: 1_000_000,
      netMinor: 1_000_000,
      isShort: false,
      isTopUp: true,
    });
  });

  it('asks the drawer to confirm, then shows the receipt as received', () => {
    const now = '2026-12-30T15:15:00Z';
    const pay = {
      type: 'pay-draw',
      period: 4,
      method: 'lynk',
      ref: 'LYNK-90412',
      shortReason: 'Two hands late',
    } as const;
    const paid = step(december, BANKER, pay, now, 'draw');
    expect(payoutToAnswer(seen(paid, 'andre'))).toMatchObject({ amountMinor: 8_000_000 });
    expect(payoutToAnswer(seen(paid, 'you'))).toBeNull();
    expect(drawReceipt(seen(paid), 'draw')?.status).toBe('Waiting for them to confirm');
    const done = step(
      paid,
      as('andre'),
      { type: 'acknowledge-draw', drawId: 'draw', memberId: 'andre' },
      now,
    );
    expect(payoutToAnswer(seen(done, 'andre'))).toBeNull();
    expect(drawReceipt(seen(done), 'draw')).toMatchObject({
      number: 'OFC-2612-D04',
      status: 'Received',
      net: 'J$80,000.00',
      details: [
        ['Paid on', '30 Dec 2026 · 10:15 am'],
        ['Method', 'Lynk · LYNK-90412'],
        ['Paid to', 'Andre Thompson'],
        ['Paid short', 'Two hands late'],
      ],
    });
  });
});

describe('a throw receipt', () => {
  it('has the number from the design, and follows the banker’s decision', () => {
    const sent = throwHand(december, 'you', 4, TODAY, 'bank', false);
    expect(throwReceipt(seen(sent, 'you'), 't-you-4')).toMatchObject({
      number: 'OFC-2612-AL07',
      state: 'pending',
      title: 'Sent to Marcia',
      period: 'December · 4 of 12',
      amount: 'J$10,000.00',
    });
    const done = step(
      sent,
      BANKER,
      { type: 'confirm-throw', throwId: 't-you-4' },
      '2026-12-24T00:42:00Z',
    );
    expect(throwReceipt(seen(done, 'you'), 't-you-4')).toMatchObject({
      state: 'confirmed',
      text: 'Marcia confirmed your December hand for Office Partner.',
      decidedText: '23 Dec 2026, 7:42 pm',
    });
    const reversed = step(done, BANKER, {
      type: 'reverse-throw',
      throwId: 't-you-4',
      reason: 'It bounced',
    });
    expect(throwReceipt(seen(reversed, 'you'), 't-you-4')?.text).toContain('It bounced');
  });
});

describe('the late-member screen', () => {
  it('matches Rushane in the design', () => {
    const view = memberView(december, 'rushane', TODAY)!;
    expect(view).toMatchObject({
      owedMinor: 1_000_000,
      owedFor: 'November',
      headline: '22 days past grace · hasn’t drawn yet',
      slot: '09 · May 2027',
      onTime: '2 of 3',
      paidInMinor: 2_000_000,
      replaceable: 'yes',
      replaceFrom: 'December',
    });
    expect(view.history.map((h) => [h.month, h.status])).toEqual([
      ['December', 'due'],
      ['November', 'late'],
      ['October', 'paid'],
      ['September', 'paid'],
    ]);
  });

  it('says why someone can’t be replaced, exactly when the core would refuse', () => {
    expect(memberView(december, 'kemar', TODAY)?.replaceable).toBe('has-drawn');
    expect(memberView(december, 'marcia', TODAY)?.replaceable).toBe('is-banker');
    expect(memberView(december, 'devon', TODAY)?.replaceFrom).toBe('January');
    for (const { id } of december.members) {
      const refused =
        'error' in
        withChanges(
          december,
          [
            {
              type: 'replace-member',
              oldMemberId: id,
              memberId: 'new',
              name: 'New',
              hasApp: true,
              reason: 'x',
            },
          ],
          NOW,
        );
      expect(memberView(december, id, TODAY)?.replaceable === 'yes').toBe(!refused);
    }
  });
});

describe('activity', () => {
  it('groups by day, newest first, and speaks to the person reading', () => {
    const [today, yesterday] = activityDays(mine, 'all', TODAY);
    expect(today?.day).toBe('Today');
    expect(today?.items[0]).toMatchObject({
      title: 'Tashana recorded a throw',
      meta: 'December · J$5,000',
    });
    expect(yesterday?.day).toBe('Yesterday');
    expect(yesterday?.items[0]?.title).toBe('Marcia recorded Pearl’s throw');
    expect(activityDays(marcias, 'all', TODAY)[1]?.items[0]?.title).toBe(
      'You recorded Pearl’s throw',
    );
  });
  it('filters by kind', () => {
    const kinds = activityDays(mine, 'draws', TODAY).flatMap((d) => d.items.map((i) => i.kind));
    expect(new Set(kinds)).toEqual(new Set(['draws']));
  });
});

describe('setting up', () => {
  const draft = demoServer().partners.OFC7Q2K!.partner;
  const board = seen(draft);

  it('starts on the 30th of next month, or the last day of February', () => {
    expect(newDraft('2026-12-23').terms.startDate).toBe('2027-01-30');
    expect(newDraft('2027-01-31').terms.startDate).toBe('2027-02-28');
    expect(newDraft('2027-02-10').terms.startDate).toBe('2027-03-30');
  });

  it('lists slots as the design does', () => {
    const rows = setupRows(board);
    expect(rows.slice(0, 4).map((r) => [r.month, r.names, r.meta])).toEqual([
      ['Jan', 'You', 'Banker · 1 hand'],
      ['Feb', 'Kemar Williams', '1 hand · added by you'],
      ['Mar', 'Pearl Johnson', '1 hand · added by you'],
      ['Apr', 'Tashana Reid + Odane Grant', '½ hand each · shared slot'],
    ]);
    expect(rows[1]?.detail).toBe('Sun 28 Feb · 2 partners done');
    expect(rows[9]).toMatchObject({ names: 'Open slot', freeHalves: 2 });
    expect(suggestedSlot(draft)).toBe(10);
  });

  it('holds the start until every slot is filled', () => {
    const before = reviewOf(board);
    expect(before.checks.map((c) => c.isDone)).toEqual([false, true, false]);
    expect(before.problems).toEqual([{ code: 'SLOT_OPEN', field: 'slot-10' }]);
    const ready = ok(
      withChanges(draft, [{ type: 'approve-join', memberId: 'rushane', slot: 10 }], NOW),
    ).partner;
    expect(reviewOf(seen(ready))).toMatchObject({
      problems: [],
      pot: 12_000_000,
      runs: '12 hands · Monthly · 30 Jan – 30 Dec 2027',
      firstDraw: 'Sat 30 Jan · You',
    });
  });

  it('shows unsent changes without touching the real partner', () => {
    const moved = ok(withChanges(draft, [{ type: 'move-slot', from: 6, to: 5 }], NOW)).partner;
    expect(setupRows(board, moved)[4]?.names).toBe('Shanice Campbell');
    expect(setupRows(board)[4]?.names).toBe('Andre Thompson');
    expect(withChanges(draft, [{ type: 'move-slot', from: 6, to: 1 }], NOW)).toHaveProperty(
      'error.code',
      'SLOT_LOCKED',
    );
  });

  it('asks a member added by hand to accept the terms', () => {
    expect(mustAcceptTerms(seen(draft, 'devon'))).toBe(true);
    expect(mustAcceptTerms(seen(draft, 'kemar'))).toBe(false);
    expect(mustAcceptTerms(board)).toBe(false);
  });
});

describe('editing a partner that has started', () => {
  const board = seen(officeDecember());
  const { terms } = board.partner;
  const days = { dueDay: terms.dueDay, drawDay: terms.drawDay, graceDays: terms.graceDays };

  it('is for the banker, and only while it runs', () => {
    expect(canEditTerms(board)).toBe(true);
    expect(canEditTerms(seen(board.partner, 'devon'))).toBe(false);
    expect(canEditTerms(seen(officeDraft()))).toBe(false);
    const devon = board.partner.members.find((m) => m.id === 'devon');
    expect(devon && canEditMember(board, devon)).toBe(true);
    expect(devon && canEditMember(seen(board.partner, 'devon'), devon)).toBe(false);
  });

  it('says what new days do before they are saved', () => {
    expect(daysPreview(board.partner, days, TODAY)).toEqual({ kind: 'same' });
    const changed = daysPreview(board.partner, { ...days, dueDay: 20 }, TODAY);
    expect(changed).toMatchObject({ kind: 'changes', month: 'January' });
    expect(changed).toHaveProperty('text', expect.stringMatching(/Wed 20 Jan.*December stays/));
    // January's throw would be due on 28 December, before December has drawn.
    expect(daysPreview(board.partner, { ...days, drawDay: 5 }, TODAY)).toMatchObject({
      kind: 'refused',
      error: { code: 'DUE_DAY_TOO_SOON', field: 'dueDay' },
    });
    expect(daysPreview(board.partner, { ...days, dueDay: 20 }, '2027-08-15')).toEqual({
      kind: 'last-month',
    });
  });

  it('lists what stays as agreed', () => {
    expect(fixedRows(board.partner).map((row) => row.value)).toEqual([
      'J$10,000',
      '12',
      'Banker assigns',
      'None',
    ]);
  });
});

describe('changing the draw order after the start', () => {
  const board = seen(officeDecember());
  const { partner } = board;
  const now = orderNow(partner);
  const order = (from: number, to: number) => {
    const next = tryMove(partner, now, from, to, NOW);
    return next && 'order' in next ? next.order : next;
  };

  it('moves people between months nobody has drawn yet', () => {
    // September to November have drawn.
    const next = order(5, 7);
    expect(next).toEqual([1, 2, 3, 4, 6, 7, 5, 8, 9, 10, 11, 12]);
    const rows = orderRows(board, next as readonly number[]);
    expect(rows.filter((row) => row.isFixed).map((row) => row.position)).toEqual([1, 2, 3]);
    expect(rows[0]?.meta).toBe('Has drawn');
    expect(rows[6]).toMatchObject({ meta: 'Was January', month: 'Mar' });
    expect(rows[7]?.meta).toBe('1 hand');
  });

  it('refuses a place that has drawn, and knows when nothing changed', () => {
    expect(order(5, 2)).toBeNull();
    expect(order(2, 5)).toBeNull();
    expect(isReordered(now)).toBe(false);
    const there = tryMove(partner, now, 5, 6, NOW);
    const back = there && 'order' in there && tryMove(partner, there.order, 6, 5, NOW);
    expect(back && 'order' in back && isReordered(back.order)).toBe(false);
  });

  it('starts again once someone else’s place or draw has changed', () => {
    const changed = withChanges(
      partner,
      [{ type: 'change-order', order: order(5, 7) as readonly number[], reason: 'Asked' }],
      NOW,
    );
    expect('partner' in changed && slotsKey(changed.partner)).not.toBe(slotsKey(partner));
    expect(slotsKey({ ...partner, draws: [] })).not.toBe(slotsKey(partner));
    expect(canReorder(partner)).toBe(true);
  });
});

describe('the figures beside a wide board', () => {
  const board = seen(officeDecember());

  it('adds up to the pot', () => {
    const stats = boardStats(board, 4, TODAY);
    expect(stats.lines.map((line) => line.amount)).toEqual(['J$80,000', 'J$15,000', 'J$25,000']);
    expect(stats).toMatchObject({ waitingNames: 'Andre · Tashana', drawer: 'Andre Thompson' });
  });

  it('finds people and partners by any part of a name', () => {
    expect(mainBoard([board], TODAY)).toBe(board);
    expect(searchPartners([board], 'PEARL', TODAY).length).toBeGreaterThan(0);
    expect(searchPartners([board], 'zzz', TODAY)).toEqual([]);
    expect(searchPartners([board], '  ', TODAY)).toEqual([]);
  });
});
