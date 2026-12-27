import type { PushProblem } from '../../shell/usePush';
import type { PortError, PortErrorCode } from '../../shell/dataPort';
import { formatTime, plural } from '../format';

/** Names to put in a sentence. Without them, it still reads well. */
interface Names {
  /** First name. */
  readonly banker?: string | undefined;
  readonly partner?: string | undefined;
}

type Sentence = string | ((error: PortError, names: Names) => string);

const slotOf = ({ field }: PortError) => /^slot-(\d+)$/.exec(field)?.[1];

/** What went wrong and what to do about it, for every reason a request can be refused. */
const SENTENCES: Readonly<Record<PortErrorCode, Sentence>> = {
  // Opening a partner
  PARTNER_NOT_FOUND:
    'We can’t find a partner with that code. Check each letter with your banker’s message.',
  CODE_NOT_RECOGNISED: (
    { field, triesLeft },
    { partner = 'this partner', banker = 'your banker' },
  ) => {
    const what =
      field === 'bankerKey'
        ? `That isn’t the banker key for ${partner}. Check each letter against your saved copy.`
        : `That code doesn’t match anyone in ${partner}. Check each letter with ${banker}’s message.`;
    return triesLeft === undefined
      ? what
      : `${what} ${plural(triesLeft, 'try', 'tries')} left, then a 10-minute pause.`;
  },
  CODE_RESET: ({ field }, { banker = 'Your banker' }) =>
    field === 'bankerKey'
      ? 'This banker key has been replaced, so this phone is signed out. If that wasn’t you, call your members now.'
      : `${banker} changed this code. Ask for the new one, then enter it here.`,
  SPARE_KEY: 'That’s your spare key. Use it on “Open as the banker” to get a new banker key.',
  TOO_FEW_MEMBERS:
    'At least two members need to have opened this partner on their phones before they can give you a new key.',
  KEY_REQUEST_NOT_FOUND:
    'That request has ended or was stopped. Ask again if you still need a key.',
  TOO_MANY_TRIES: ({ retryAt }) =>
    retryAt === undefined
      ? 'Too many wrong tries. Wait 10 minutes, then try again.'
      : `Too many wrong tries. You can try again at ${formatTime(retryAt)}.`,
  TOO_MANY_KEY_REQUESTS:
    'Five people are already being approved for a new key. Ask your members to check with you, or try again in a few days.',
  OFFLINE: 'We couldn’t connect. Check your internet, then try again. Nothing was recorded twice.',

  // Setting up
  NAME_REQUIRED: 'Enter a name.',
  TOO_LONG: 'That’s too long. Shorten it, then try again.',
  HAND_INVALID: 'Enter a hand amount that can be split in two, such as 10,000.',
  HANDS_INVALID: 'Choose a number of hands that fits this partner.',
  DATE_INVALID: 'Choose a date.',
  DAY_INVALID: 'Choose a day from 1 to 31.',
  DUE_DAY_TOO_SOON:
    'The first throw on the new days would be due before this month’s draw. Choose a later due day.',
  NO_MONTHS_LEFT: 'This is the last month, so there’s no later month to change.',
  NOTHING_CHANGED: 'Nothing is different yet. Change something, then save.',
  GRACE_INVALID: 'Choose from 0 to 27 days of grace.',
  FEE_INVALID: 'Enter a fee that is more than zero and less than the pot.',
  LOCKED_SLOTS_INVALID: 'You can’t lock more slots than there are hands.',
  THRESHOLD_INVALID: 'Choose from 1 to 365 days.',
  NO_OPEN_SLOT: 'There aren’t enough open slots for that many hands.',
  SLOT_TAKEN: 'That slot is already full. Choose another one.',
  SLOT_NOT_FOUND: 'That slot doesn’t exist. Choose another one.',
  SLOT_LOCKED: (error) =>
    `Slot ${slotOf(error) ?? 'number'} is only for members who have completed a partner, or who you vouch for.`,
  SLOT_OPEN: (error) =>
    `Slot ${slotOf(error) ?? 'number'} is open. Add someone to it before you start.`,
  HALF_UNPAIRED: (error) =>
    `Slot ${slotOf(error) ?? 'number'} has only ½ a hand. Add another ½ hand before you start.`,
  SLOTS_IN_USE: 'Some of those slots have members. Move or remove them first.',
  BANKER_NOT_FIRST: 'Your fee is the first draw, so you need to be in slot 1.',
  CANNOT_REMOVE_BANKER: 'The banker can’t be removed from their own partner.',
  ID_TAKEN: 'That person is already in this partner.',

  // Throws
  AMOUNT_INVALID: 'Enter the amount you threw, such as 10,000.',
  AMOUNT_TOO_HIGH: 'That is more than what’s left to throw this month.',
  ALREADY_THROWN: 'This month’s throw is already recorded.',
  NOTHING_TO_DELETE: 'Those details have already been deleted.',
  NOTHING_OWED: 'There is nothing left to throw here.',
  PERIOD_NOT_OPEN: 'That month hasn’t started yet.',
  DATE_IN_FUTURE: 'Choose today or an earlier date.',
  THROW_NOT_FOUND: 'We can’t find that throw. Go back and open it again.',
  THROW_NOT_PENDING: 'That throw has already been decided.',
  THROW_NOT_CONFIRMED: 'Only a confirmed throw can be reversed.',
  ALREADY_REVERSED: 'That has already been reversed.',
  REASON_REQUIRED: 'Give a reason. Everyone in the partner will see it.',

  // Draws
  NOTHING_TO_PAY: 'There’s no confirmed money to pay out yet.',
  POT_SHORT: 'The pot is short. Say why you’re paying it now. Everyone will see the reason.',
  DRAW_NOT_FOUND: 'We can’t find that draw. Go back and open it again.',
  DRAW_ALREADY_PAID: 'That money has already been paid out.',
  ALREADY_ACKNOWLEDGED: 'This draw is already confirmed as received.',

  // Swaps and members
  SLOT_ALREADY_DRAWN: 'One of those slots has already drawn, so it has to stay where it is.',
  LAST_SLOT_FIXED:
    'The last month has throws already, and its drawer throws less, so the last slot has to stay.',
  SWAP_NOT_FOUND: 'We can’t find that swap request.',
  SWAP_CLOSED: 'This swap can’t go ahead any more.',
  SWAP_NOT_AGREED: 'Everyone in both slots has to agree first.',
  MEMBER_NOT_FOUND: 'We can’t find that member. Go back and open them again.',
  MEMBER_HAS_DRAWN:
    'They have already drawn, so nobody can take their place. What they owe stays on the board.',
  NOT_ALLOWED: 'You can’t do that in this partner.',
  WRONG_STATUS: 'This partner has moved on, so that can’t be done now.',
};

export function errorText(error: PortError, names: Names = {}): string {
  const sentence = SENTENCES[error.code];
  return typeof sentence === 'string' ? sentence : sentence(error, names);
}

/** Why the reminders switch didn't do all it should. */
export const REMINDER_PROBLEMS: Readonly<
  Record<PushProblem, readonly [title: string, text: string]>
> = {
  refused: [
    'Reminders are still off',
    'Your phone needs your permission to show them. Try again and choose Allow.',
  ],
  failed: ['Reminders didn’t change', 'Check your internet, then try again.'],
  later: [
    'Reminders are on, but not for every partner yet',
    'We couldn’t reach them all. We’ll finish when you’re back online.',
  ],
};
