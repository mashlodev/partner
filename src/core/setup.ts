import { parseDate, periodDates } from './dates';
import { feeOn, netDraw, potMinor, slotPayouts } from './money';
import { halvesIn, lockedSlotProblems } from './slots';
import {
  type CoreError,
  type ErrorCode,
  type Failure,
  type Member,
  type Partner,
  type PlainDate,
  type Terms,
  fail,
} from './types';

/** Keeps every sum and percentage well inside exact integers, even with 100 hands. */
const MAX_HAND_MINOR = 1_000_000_000;

const isWhole = (n: number, min: number, max: number) =>
  Number.isInteger(n) && n >= min && n <= max;

/** The most characters each thing people type may have. The database has the same limits. */
const LONGEST = { name: 80, phone: 30, reason: 300, ref: 80, shortReason: 300 } as const;

/** The first field that is too long, if any. */
export function tooLong(typed: object): Failure | null {
  const fields = Object.keys(LONGEST) as (keyof typeof LONGEST)[];
  const values: Partial<Record<string, unknown>> = { ...typed };
  const field = fields.find((name) => {
    const text = values[name];
    // Counted in whole characters, as the database does, so an emoji is one.
    return typeof text === 'string' && Array.from(text).length > LONGEST[name];
  });
  return field === undefined ? null : fail('TOO_LONG', field);
}

export const isBlank = (text: string): boolean => text.trim() === '';

function feeIsValid({ fee, handMinor, nHands }: Terms): boolean {
  if (fee.kind === 'fixed') return isWhole(fee.amountMinor, 1, handMinor * (nHands - 1) - 1);
  if (fee.kind === 'percent') return isWhole(fee.basisPoints, 1, 9_999);
  return true;
}

/** Every problem with the terms, so a form can show them all at once. */
export function validateTerms(terms: Terms): CoreError[] {
  const { handMinor, nHands, lockedSlots, defaultAfterDays } = terms;
  const handOk = isWhole(handMinor, 2, MAX_HAND_MINOR) && handMinor % 2 === 0;
  const handsOk = isWhole(nHands, 2, 100);
  const checks: [boolean, ErrorCode, keyof Terms][] = [
    [!isBlank(terms.name), 'NAME_REQUIRED', 'name'],
    [tooLong({ name: terms.name }) === null, 'TOO_LONG', 'name'],
    [handOk, 'HAND_INVALID', 'handMinor'],
    [handsOk, 'HANDS_INVALID', 'nHands'],
    [parseDate(terms.startDate) !== null, 'DATE_INVALID', 'startDate'],
    [isWhole(terms.dueDay, 1, 31), 'DAY_INVALID', 'dueDay'],
    [isWhole(terms.drawDay, 1, 31), 'DAY_INVALID', 'drawDay'],
    [isWhole(terms.graceDays, 0, 27), 'GRACE_INVALID', 'graceDays'],
    // The fee and locked slots are measured against the hand and hands, so wait for those.
    [!handOk || !handsOk || feeIsValid(terms), 'FEE_INVALID', 'fee'],
    [!handsOk || isWhole(lockedSlots, 0, nHands), 'LOCKED_SLOTS_INVALID', 'lockedSlots'],
    [
      defaultAfterDays === null || isWhole(defaultAfterDays, 1, 365),
      'THRESHOLD_INVALID',
      'defaultAfterDays',
    ],
  ];
  return checks.filter(([valid]) => !valid).map(([, code, field]) => ({ code, field }));
}

const isTrusted = (member: Member) =>
  member.isBanker || member.trustedByBanker || member.partnersCompleted > 0;

export const trustedIds = (members: readonly Member[]): ReadonlySet<string> =>
  new Set(members.filter(isTrusted).map((member) => member.id));

/** Everything that stops the partner from starting. An empty list means it is ready. */
export function validateSetup({ terms, slots, members }: Partner): CoreError[] {
  const problems = validateTerms(terms);
  for (const { position, shares } of slots) {
    const field = `slot-${String(position)}`;
    if (shares.length === 0) problems.push({ code: 'SLOT_OPEN', field });
    else if (halvesIn(shares) < 2) problems.push({ code: 'HALF_UNPAIRED', field });
  }
  for (const position of lockedSlotProblems(slots, terms.lockedSlots, trustedIds(members)))
    problems.push({ code: 'SLOT_LOCKED', field: `slot-${String(position)}` });

  const bankerId = members.find((member) => member.isBanker)?.id;
  const bankerIsFirst = slots[0]?.shares.every((share) => share.memberId === bankerId) ?? false;
  if (terms.fee.kind === 'first-draw' && !bankerIsFirst)
    problems.push({ code: 'BANKER_NOT_FIRST', field: 'slot-1' });
  return problems;
}

export interface ScheduleRow {
  readonly period: number;
  readonly dueDate: PlainDate;
  readonly drawDate: PlainDate;
  readonly potMinor: number;
  readonly feeMinor: number;
  readonly netMinor: number;
  readonly payouts: readonly { readonly memberId: string; readonly amountMinor: number }[];
}

/** Who draws when and what they get, if everyone throws (FR-16). */
export function schedule({ terms, slots }: Partner): ScheduleRow[] {
  return slots.map(({ position: period, shares }) => {
    const pot = potMinor(terms, period);
    const netMinor = netDraw(terms, pot);
    return {
      period,
      ...periodDates(terms, period),
      potMinor: pot,
      feeMinor: feeOn(terms, pot),
      netMinor,
      payouts: slotPayouts(netMinor, shares),
    };
  });
}
