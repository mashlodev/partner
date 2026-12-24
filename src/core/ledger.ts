import { throwDue } from './money';
import type { Draw, Member, Partner, Throw } from './types';

export const findMember = (state: Partner, id: string): Member | undefined =>
  state.members.find((member) => member.id === id);

export const isReversed = (state: Partner, id: string): boolean =>
  state.reversals.some((reversal) => reversal.targetId === id);

/** Remembers an answer for as long as its state is in use. Safe because a state never changes. */
function remembered<T>(work: (state: Partner) => T): (state: Partner) => T {
  const answers = new WeakMap<Partner, { readonly answer: T }>();
  return (state) => {
    let known = answers.get(state);
    if (!known) answers.set(state, (known = { answer: work(state) }));
    return known.answer;
  };
}

/** Throws that still count: pending or confirmed, and not reversed. */
export const liveThrows = remembered((state): readonly Throw[] => {
  const reversed = new Set(state.reversals.map((reversal) => reversal.targetId));
  return state.throws.filter((t) => t.status !== 'rejected' && !reversed.has(t.id));
});

const throwsByMember = remembered((state) => {
  const found = new Map<string, Map<number, Throw[]>>();
  for (const t of liveThrows(state)) {
    let periods = found.get(t.memberId);
    if (!periods) found.set(t.memberId, (periods = new Map<number, Throw[]>()));
    const same = periods.get(t.period);
    if (same) same.push(t);
    else periods.set(t.period, [t]);
  }
  return found;
});

/** One member's live throws for one period. A board asks this for every member and month. */
export const throwsOf = (state: Partner, memberId: string, period: number): readonly Throw[] =>
  throwsByMember(state).get(memberId)?.get(period) ?? [];

export const liveDraws = (state: Partner, period: number): readonly Draw[] =>
  state.draws.filter((draw) => draw.period === period && !isReversed(state, draw.id));

/** A slot has drawn once any of its pot has been paid out. */
export const hasDrawn = (state: Partner, position: number): boolean =>
  liveDraws(state, position).length > 0;

/** What a member must throw in a period. */
export function dueMinor({ terms, slots }: Partner, member: Member, period: number): number {
  if (member.status === 'requested' || period < member.fromPeriod) return 0;
  if (member.toPeriod !== null && period > member.toPeriod) return 0;
  const isExemptPeriod = terms.lastDrawerExempt && period === terms.nHands;
  const exempt = isExemptPeriod
    ? (slots[period - 1]?.shares.find((share) => share.memberId === member.id)?.halves ?? 0)
    : 0;
  return throwDue(terms.handMinor, member.halves - exempt);
}

export interface Paid {
  readonly confirmedMinor: number;
  readonly pendingMinor: number;
}

export function totalThrown(throws: readonly Throw[]): Paid {
  let confirmedMinor = 0;
  let pendingMinor = 0;
  for (const t of throws) {
    if (t.status === 'confirmed') confirmedMinor += t.amountMinor;
    else pendingMinor += t.amountMinor;
  }
  return { confirmedMinor, pendingMinor };
}

export const sum = (amounts: readonly number[]): number => amounts.reduce((a, b) => a + b, 0);
