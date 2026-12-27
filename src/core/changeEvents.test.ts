import { describe, expect, it } from 'vitest';
import { currentPeriod, periodDates } from './dates';
import { apply } from './reducer';
import { BANKER, NOW, TODAY, as, officeDecember, officeDraft } from './sample/officePartner';
import { ok } from './sample/ok';
import { memberStatus, reconcile } from './status';
import type { Actor, EventBody, Partner } from './types';

const december = officeDecember();
let n = 0;
const send = (state: Partner, event: EventBody, by: Actor = BANKER, now = NOW) =>
  apply(state, { ...event, by, id: `c${String(++n)}` }, now);
const errorOf = (...args: Parameters<typeof send>) => {
  const result = send(...args);
  return 'error' in result ? result.error : null;
};
const { name, dueDay, drawDay, graceDays } = december.terms;
const same = { type: 'change-terms', name, dueDay, drawDay, graceDays } as const;
const datesOf = (state: Partner) => state.slots.map((s) => periodDates(state.terms, s.position));

describe('changing a partner that has started', () => {
  it('moves the days from next month on, and leaves every month so far alone', () => {
    const { state } = ok(send(december, { ...same, dueDay: 3, drawDay: 5, graceDays: 1 }));
    expect(datesOf(state).slice(0, 4)).toEqual(datesOf(december).slice(0, 4));
    expect(datesOf(state)[4]).toEqual({ dueDate: '2027-01-03', drawDate: '2027-01-05' });
    expect(datesOf(state)[11]).toEqual({ dueDate: '2027-08-03', drawDate: '2027-08-05' });
    expect(currentPeriod(state.terms, TODAY)).toBe(4);
    // December still has its three days of grace.
    expect(memberStatus(state, 'you', 4, '2026-12-31')).toBe('due');
    expect(memberStatus(state, 'you', 5, '2027-01-05')).toBe('late');
    expect(state.throws).toEqual(december.throws);
    expect(state.draws).toEqual(december.draws);
    expect(reconcile(state)).toEqual(reconcile(december));
  });

  it('says what changed in the log, and asks members to accept the new days', () => {
    const accepted: Partner = {
      ...december,
      members: december.members.map((m) => ({ ...m, termsAcceptedAt: NOW })),
    };
    const { state } = ok(send(accepted, { ...same, dueDay: 25, name: ' Work Partner ' }));
    expect(state.log.at(-1)).toMatchObject({
      type: 'change-terms',
      period: 5,
      changes: [
        { field: 'name', from: 'Office Partner', to: 'Work Partner' },
        { field: 'dueDay', from: 28, to: 25 },
      ],
    });
    expect(state.members.some((m) => m.termsAcceptedAt !== undefined)).toBe(false);

    const renamed = ok(send(accepted, { ...same, name: 'Work Partner' })).state;
    expect(renamed.members).toEqual(accepted.members);
    expect(renamed.log.at(-1)).not.toHaveProperty('period');
  });

  it('keeps every earlier set of days, and forgets one changed back in time', () => {
    const once = ok(send(december, { ...same, dueDay: 20 })).state;
    const twice = ok(send(once, { ...same, dueDay: 22 })).state;
    expect(twice.terms.earlier).toEqual([{ through: 4, dueDay: 28, drawDay: 30, graceDays: 3 }]);
    expect(ok(send(twice, same)).state.terms).toEqual(december.terms);

    const later = ok(send(twice, { ...same, dueDay: 10 }, BANKER, '2027-02-10T12:00:00Z')).state;
    expect(datesOf(later).map((d) => d.dueDate.slice(5))).toEqual(
      ['09-28', '10-28', '11-28', '12-28', '01-22', '02-22'].concat(
        ['03', '04', '05', '06', '07', '08'].map((month) => `${month}-10`),
      ),
    );
  });

  it('never moves the months along when the draw day falls before the start date', () => {
    const { state } = ok(send(december, { ...same, dueDay: 1, drawDay: 1 }));
    expect(datesOf(state)[4]?.drawDate).toBe('2027-01-01');
  });

  it('refuses what can’t work', () => {
    const cases: [Partial<typeof same> | Record<string, unknown>, string][] = [
      [{}, 'NOTHING_CHANGED'],
      [{ name: ' ' }, 'NAME_REQUIRED'],
      [{ name: 'x'.repeat(81) }, 'TOO_LONG'],
      [{ dueDay: 32 }, 'DAY_INVALID'],
      [{ drawDay: 0 }, 'DAY_INVALID'],
      [{ graceDays: 28 }, 'GRACE_INVALID'],
      // Due on 28 December for January, before December has drawn.
      [{ drawDay: 5 }, 'DUE_DAY_TOO_SOON'],
    ];
    for (const [change, code] of cases)
      expect(errorOf(december, { ...same, ...change })?.code).toBe(code);
    expect(errorOf(december, { ...same, dueDay: 20 }, BANKER, '2027-08-15T12:00:00Z')?.code).toBe(
      'NO_MONTHS_LEFT',
    );
    expect(errorOf(december, { ...same, dueDay: 20 }, as('you'))?.code).toBe('NOT_ALLOWED');
    expect(errorOf(officeDraft(), { ...same, dueDay: 20 })?.code).toBe('WRONG_STATUS');
  });
});

describe('changing a member’s details', () => {
  const pearl = december.members.find((m) => m.id === 'pearl')!;
  const event = {
    type: 'update-member',
    memberId: 'pearl',
    name: ' Pearl Johnson-Reid ',
    phone: '876-555-0199',
    hasApp: true,
  } as const;

  it('changes the name, the phone number and whether they use the app, and nothing else', () => {
    const { state } = ok(send(december, event));
    expect(state.members.find((m) => m.id === 'pearl')).toEqual({
      ...pearl,
      name: 'Pearl Johnson-Reid',
      phone: '876-555-0199',
      hasApp: true,
    });
    expect({ ...state, members: [], log: [] }).toEqual({ ...december, members: [], log: [] });
    // Everyone sees the log, so it holds neither the old details nor the new ones.
    expect(JSON.stringify(state.log.at(-1))).not.toMatch(/876|Reid/);
  });

  it('removes a phone number left empty', () => {
    const { phone: _phone, ...rest } = event;
    const { state } = ok(send(december, rest));
    expect(state.members.find((m) => m.id === 'pearl')).not.toHaveProperty('phone');
  });

  it('can’t stop someone using the app, which would let the banker answer for them', () => {
    const { state } = ok(send(december, { ...event, memberId: 'you', hasApp: false }));
    expect(state.members.find((m) => m.id === 'you')?.hasApp).toBe(true);
  });

  it('is refused for anyone else, for nobody, and for deleted details', () => {
    expect(errorOf(december, event, as('pearl'))?.code).toBe('NOT_ALLOWED');
    expect(errorOf(december, { ...event, memberId: 'nobody' })?.code).toBe('MEMBER_NOT_FOUND');
    expect(errorOf(december, { ...event, name: ' ' })?.code).toBe('NAME_REQUIRED');
    expect(
      errorOf(december, { ...event, name: pearl.name, phone: '876-555-0100', hasApp: false })?.code,
    ).toBe('NOTHING_CHANGED');
    const deleted: Partner = {
      ...december,
      members: december.members.map((m) =>
        m.id === 'pearl' ? { ...m, name: 'Former member 3' } : m,
      ),
    };
    expect(errorOf(deleted, event)?.code).toBe('MEMBER_NOT_FOUND');
  });
});
