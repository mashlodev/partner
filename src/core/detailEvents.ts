import type { Handlers } from './events';
import { findMember } from './ledger';
import { type Member, type Partner, fail } from './types';

/** Stands in for a deleted name, so the record still says whose throws were whose. */
const formerName = (members: readonly Member[], member: Member) =>
  `Former member ${String(members.indexOf(member) + 1)}`;

export const isFormerName = (name: string): boolean => /^Former member \d+$/.test(name);

/** The others need the name while money can still move. */
export const canDeleteName = ({ status }: Pick<Partner, 'status'>, member: Member): boolean =>
  status === 'completed' || status === 'cancelled' || member.status === 'replaced';

export const detailHandlers: Handlers<'delete-phone' | 'delete-name'> = {
  'delete-phone': (state, { memberId }) => {
    const { members } = state;
    const member = findMember(state, memberId);
    if (!member) return fail('MEMBER_NOT_FOUND', 'memberId');
    if (member.phone === undefined) return fail('NOTHING_TO_DELETE', 'memberId');
    const { phone: _phone, ...rest } = member;
    return { members: members.map((m) => (m === member ? rest : m)) };
  },

  'delete-name': (state, { memberId }) => {
    const { members } = state;
    const member = findMember(state, memberId);
    if (!member) return fail('MEMBER_NOT_FOUND', 'memberId');
    if (!canDeleteName(state, member)) return fail('WRONG_STATUS', 'status');
    const name = formerName(members, member);
    if (member.name === name && member.phone === undefined)
      return fail('NOTHING_TO_DELETE', 'memberId');
    const { phone: _phone, ...rest } = member;
    return { members: members.map((m) => (m === member ? { ...rest, name } : m)) };
  },
};
