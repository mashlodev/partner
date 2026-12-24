import { describe, expect, it } from 'vitest';
import { apply } from './reducer';
import { BANKER, NOW, as, officeDecember } from './sample/officePartner';
import { ok } from './sample/ok';
import type { Actor, EventBody, Partner } from './types';

const base = officeDecember();
const december: Partner = {
  ...base,
  members: base.members.map((m) => ({ ...m, phone: '876-555-0142' })),
};
const finished: Partner = { ...december, status: 'cancelled' };
let n = 0;
const send = (state: Partner, by: Actor, event: EventBody) =>
  apply(state, { ...event, by, id: `d${String(++n)}` }, NOW);
const place = december.members.findIndex((m) => m.id === 'you') + 1;
const you = (state: Partner) => state.members.find((m) => m.id === 'you')!;
const errorOf = (result: ReturnType<typeof apply>) => ('error' in result ? result.error : null);

describe('deleting a phone number', () => {
  it('works at any time, for the member or the banker, and touches nothing else', () => {
    for (const by of [as('you'), BANKER]) {
      const { state } = ok(send(december, by, { type: 'delete-phone', memberId: 'you' }));
      const { phone: _phone, ...rest } = you(december);
      expect(you(state)).toEqual(rest);
      expect({ ...state, members: [], log: [] }).toEqual({ ...december, members: [], log: [] });
      expect(errorOf(send(state, by, { type: 'delete-phone', memberId: 'you' }))).toEqual({
        code: 'NOTHING_TO_DELETE',
        field: 'memberId',
      });
    }
  });

  it('is refused to anyone else', () => {
    const other = december.members.find((m) => m.id !== 'you' && !m.isBanker)!.id;
    for (const type of ['delete-phone', 'delete-name'] as const)
      expect(errorOf(send(finished, as(other), { type, memberId: 'you' }))?.code).toBe(
        'NOT_ALLOWED',
      );
  });
});

describe('deleting a name', () => {
  const event = { type: 'delete-name', memberId: 'you' } as const;

  it('waits until the partner is over', () => {
    expect(errorOf(send(december, as('you'), event))?.code).toBe('WRONG_STATUS');
    expect(errorOf(send({ ...december, status: 'paused' }, BANKER, event))?.code).toBe(
      'WRONG_STATUS',
    );
  });

  it('leaves the money on the record under a plain label, and takes the phone number too', () => {
    const { state } = ok(send(finished, as('you'), event));
    expect(you(state)).toMatchObject({ name: `Former member ${String(place)}` });
    expect(you(state)).not.toHaveProperty('phone');
    expect(state.throws).toEqual(december.throws);
    expect(state.draws).toEqual(december.draws);
    expect(JSON.stringify(state)).not.toContain(you(december).name);
    expect(errorOf(send(state, as('you'), event))?.code).toBe('NOTHING_TO_DELETE');
  });

  it('works for someone who has been replaced while the partner carries on', () => {
    const left: Partner = {
      ...december,
      members: december.members.map((m) => (m.id === 'you' ? { ...m, status: 'replaced' } : m)),
    };
    expect(you(ok(send(left, BANKER, event)).state).name).toContain('Former member');
  });

  it('says so when there is nobody to delete', () => {
    for (const type of ['delete-phone', 'delete-name'] as const)
      expect(errorOf(send(finished, BANKER, { type, memberId: 'nobody' }))?.code).toBe(
        'MEMBER_NOT_FOUND',
      );
  });
});
