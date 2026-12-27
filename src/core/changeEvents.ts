import { currentPeriod, daysIn, jamaicaDate, periodDates } from './dates';
import { isFormerName } from './detailEvents';
import type { Handlers } from './events';
import { findMember } from './ledger';
import { isBlank, validateTerms } from './setup';
import {
  type Failure,
  type LogEntry,
  type MonthDays,
  type PlainDate,
  type Terms,
  fail,
} from './types';

const DAYS = ['dueDay', 'drawDay', 'graceDays'] as const;

const sameDays = (a: MonthDays, b: MonthDays) => DAYS.every((day) => a[day] === b[day]);

/** The terms with new days from next month on. Every month up to this one keeps its own. */
export function withNewDays(
  terms: Terms,
  days: MonthDays,
  today: PlainDate,
): { readonly terms: Terms } | Failure {
  const { earlier: before = [], ...rest } = terms;
  const through = currentPeriod(terms, today);
  if (through === terms.nHands) return fail('NO_MONTHS_LEFT', 'dueDay');
  const { dueDay, drawDay, graceDays } = daysIn(terms, through);
  const now = { dueDay, drawDay, graceDays };
  const kept = before.filter((entry) => entry.through < through);
  // Changing back before the new days begin leaves nothing to remember.
  const earlier = sameDays(now, days) ? kept : [...kept, { through, ...now }];
  const changed = { ...rest, ...days, ...(earlier.length > 0 && { earlier }) };
  // A month opens once the draw before it is over, so nobody could throw any sooner.
  if (periodDates(changed, through + 1).dueDate <= periodDates(changed, through).drawDate)
    return fail('DUE_DAY_TOO_SOON', 'dueDay');
  return { terms: changed };
}

/** What changed, for the log, and the first month it counts for. */
export function termsChange(before: Terms, after: Terms): Pick<LogEntry, 'changes' | 'period'> {
  const changes = (['name', ...DAYS] as const)
    .filter((field) => before[field] !== after[field])
    .map((field) => ({ field, from: before[field], to: after[field] }));
  const last = after.earlier?.at(-1);
  return { changes, ...(!sameDays(before, after) && last && { period: last.through + 1 }) };
}

export const changeHandlers: Handlers<'change-terms' | 'update-member'> = {
  'change-terms': (state, event, now) => {
    const { dueDay, drawDay, graceDays } = event;
    const days = { dueDay, drawDay, graceDays };
    const name = event.name.trim();
    const problem = validateTerms({ ...state.terms, ...days, name })[0];
    if (problem) return { error: problem };
    if (sameDays(state.terms, days))
      return name === state.terms.name
        ? fail('NOTHING_CHANGED', 'name')
        : { terms: { ...state.terms, name } };
    const changed = withNewDays({ ...state.terms, name }, days, jamaicaDate(now));
    if ('error' in changed) return changed;
    // They accepted the old days, so they need to see the new ones.
    const members = state.members.map(({ termsAcceptedAt: _old, ...member }) => member);
    return { terms: changed.terms, members };
  },

  'update-member': (state, { memberId, name: typed, phone, hasApp }) => {
    const member = findMember(state, memberId);
    // Someone who left, or whose details were deleted, stays as they are.
    if (
      !member ||
      member.status === 'requested' ||
      member.status === 'replaced' ||
      isFormerName(member.name)
    )
      return fail('MEMBER_NOT_FOUND', 'memberId');
    if (isBlank(typed)) return fail('NAME_REQUIRED', 'name');
    const name = typed.trim();
    const usesApp = member.hasApp || hasApp;
    if (name === member.name && phone === member.phone && usesApp === member.hasApp)
      return fail('NOTHING_CHANGED', 'name');
    const { phone: _old, ...rest } = member;
    const updated = { ...rest, name, hasApp: usesApp, ...(phone !== undefined && { phone }) };
    return { members: state.members.map((m) => (m === member ? updated : m)) };
  },
};
