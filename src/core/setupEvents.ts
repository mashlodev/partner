import type { Handlers } from './events';
import { findMember } from './ledger';
import { isBlank, tooLong, trustedIds, validateSetup, validateTerms } from './setup';
import { ballot, moveSlot, pairHalves, placeMember, resizeSlots, sortSlots } from './slots';
import {
  type Failure,
  type Instant,
  type Member,
  type Partner,
  type Slot,
  type Terms,
  fail,
} from './types';

type SetupEvent =
  | 'update-terms'
  | 'add-member'
  | 'request-join'
  | 'approve-join'
  | 'remove-member'
  | 'trust-member'
  | 'move-slot'
  | 'pair-halves'
  | 'sort-slots'
  | 'ballot'
  | 'accept-terms'
  | 'start'
  | 'cancel';

type NewMember = Pick<Member, 'id' | 'name' | 'halves' | 'hasApp' | 'addedBy' | 'status'> & {
  readonly phone?: string | undefined;
  readonly preferredPeriod?: number | undefined;
  readonly partnersCompleted?: number | undefined;
  readonly isBanker?: boolean;
  readonly fromPeriod?: number;
  readonly termsAcceptedAt?: Instant;
};

/** Checks and fills in a new member. Used while setting up and when replacing someone. */
export function newMember(
  members: readonly Member[],
  { phone, preferredPeriod, ...person }: NewMember,
  now: Instant,
): { readonly member: Member } | Failure {
  if (isBlank(person.name)) return fail('NAME_REQUIRED', 'name');
  const minimum = person.isBanker ? 0 : 1;
  if (!Number.isInteger(person.halves) || person.halves < minimum)
    return fail('HANDS_INVALID', 'halves');
  if (members.some((member) => member.id === person.id)) return fail('ID_TAKEN', 'memberId');
  return {
    member: {
      ...person,
      name: person.name.trim(),
      ...(phone !== undefined && { phone }),
      ...(preferredPeriod !== undefined && { preferredPeriod }),
      isBanker: person.isBanker ?? false,
      partnersCompleted: person.partnersCompleted ?? 0,
      trustedByBanker: false,
      joinedAt: now,
      fromPeriod: person.fromPeriod ?? 1,
      toPeriod: null,
    },
  };
}

export const updateMember = (
  members: readonly Member[],
  id: string,
  change: Partial<Member>,
): readonly Member[] => members.map((m) => (m.id === id ? { ...m, ...change } : m));

function seat(
  { terms, slots }: Pick<Partner, 'terms' | 'slots'>,
  members: readonly Member[],
  member: Member,
  asked?: number,
): Partial<Partner> | Failure {
  const placed = placeMember(slots, member, terms.lockedSlots, trustedIds(members), asked);
  return 'error' in placed ? placed : { members, slots: placed.slots };
}

export function createPartner(
  { earlier: _none, ...terms }: Terms,
  banker: {
    readonly id: string;
    readonly name: string;
    readonly halves: number;
    readonly slot?: number;
  },
  now: Instant,
): { readonly state: Partner } | Failure {
  const problem = validateTerms(terms)[0];
  if (problem) return { error: problem };
  if (isBlank(banker.name)) return fail('NAME_REQUIRED', 'bankerName');
  if (tooLong({ name: banker.name })) return fail('TOO_LONG', 'bankerName');
  const { slot, ...person } = banker;
  const added = newMember(
    [],
    { ...person, isBanker: true, hasApp: true, addedBy: 'banker', status: 'active' },
    now,
  );
  if ('error' in added) return added;

  const empty: Partner = {
    status: 'draft',
    terms,
    members: [added.member],
    slots: Array.from({ length: terms.nHands }, (_, i): Slot => ({ position: i + 1, shares: [] })),
    throws: [],
    draws: [],
    reversals: [],
    swaps: [],
    log: [],
  };
  const seated = seat(empty, empty.members, added.member, slot);
  return 'error' in seated ? seated : { state: { ...empty, ...seated } };
}

function rankBy(order: 'trust' | 'joined', members: readonly Member[]): (id: string) => number {
  const byJoinDate = [...members].sort((a, b) => (a.joinedAt < b.joinedAt ? -1 : 1));
  const ranks = new Map(
    byJoinDate.map((member, i): [string, number] => {
      if (order === 'joined') return [member.id, i];
      if (member.isBanker) return [member.id, -Infinity];
      // Vouched for by the banker: after proven members, before new ones.
      return [member.id, -(member.partnersCompleted || (member.trustedByBanker ? 0.5 : 0))];
    }),
  );
  return (id) => ranks.get(id) ?? Infinity;
}

export const setupHandlers: Handlers<SetupEvent> = {
  'update-terms': (state, { terms: { earlier: _none, ...terms } }) => {
    const problem = validateTerms(terms)[0];
    if (problem) return { error: problem };
    const resized = resizeSlots(state.slots, terms.nHands);
    if ('error' in resized) return resized;
    // They accepted the old terms, so they need to see the new ones.
    const members = state.members.map(({ termsAcceptedAt: _old, ...member }) => member);
    return { terms, slots: resized.slots, members };
  },

  'add-member': (state, event, now) => {
    const { memberId: id, name, phone, halves, hasApp, partnersCompleted } = event;
    const added = newMember(
      state.members,
      { id, name, phone, halves, hasApp, partnersCompleted, addedBy: 'banker', status: 'active' },
      now,
    );
    if ('error' in added) return added;
    return seat(state, [...state.members, added.member], added.member, event.slot);
  },

  'request-join': (state, event, now) => {
    const { memberId: id, name, phone, halves, preferredPeriod } = event;
    const added = newMember(
      state.members,
      {
        id,
        name,
        phone,
        halves,
        preferredPeriod,
        hasApp: true,
        addedBy: 'request',
        status: 'requested',
        // The invite shows the terms, so asking to join accepts them (FR-04).
        termsAcceptedAt: now,
      },
      now,
    );
    return 'error' in added ? added : { members: [...state.members, added.member] };
  },

  'approve-join': (state, { memberId, slot }) => {
    const member = findMember(state, memberId);
    if (member?.status !== 'requested') return fail('MEMBER_NOT_FOUND', 'memberId');
    return seat(state, updateMember(state.members, memberId, { status: 'active' }), member, slot);
  },

  'remove-member': (state, { memberId }) => {
    const member = findMember(state, memberId);
    if (!member) return fail('MEMBER_NOT_FOUND', 'memberId');
    if (member.isBanker) return fail('CANNOT_REMOVE_BANKER', 'memberId');
    return {
      members: state.members.filter((m) => m !== member),
      slots: state.slots.map((slot) => ({
        ...slot,
        shares: slot.shares.filter((share) => share.memberId !== memberId),
      })),
    };
  },

  'trust-member': (state, { memberId }) =>
    findMember(state, memberId)
      ? { members: updateMember(state.members, memberId, { trustedByBanker: true }) }
      : fail('MEMBER_NOT_FOUND', 'memberId'),

  'move-slot': ({ slots, terms, members }, { from, to }) =>
    moveSlot(slots, from, to, terms.lockedSlots, trustedIds(members)),

  'pair-halves': ({ slots }, { from, to }) => pairHalves(slots, from, to),

  'sort-slots': ({ slots, members }, { order }) => ({
    slots: sortSlots(slots, rankBy(order, members)),
  }),

  ballot: ({ slots, terms, members }, { pinned, seed }) =>
    ballot(slots, pinned, seed, terms.lockedSlots, trustedIds(members)),

  'accept-terms': ({ members }, { memberId }, now) => ({
    members: updateMember(members, memberId, { termsAcceptedAt: now }),
  }),

  start: (state) => {
    const problem = validateSetup(state)[0];
    if (problem) return { error: problem };
    return { status: 'active', members: state.members.filter((m) => m.status !== 'requested') };
  },

  cancel: () => ({ status: 'cancelled' }),
};
