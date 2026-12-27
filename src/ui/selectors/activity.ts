import { addDays, jamaicaDate } from '../../core/dates';
import type { LogEntry, PlainDate, SlotMove, TermsChange } from '../../core/types';
import type { Board } from '../../shell/dataPort';
import type { IconName } from '../atoms';
import { firstName, formatDate, formatMoney, formatTime, ordinal, plural } from '../format';
import { bankerFirstName, nameFor, periodMonth, viewerOf } from './partner';

export type ActivityKind = 'throws' | 'draws' | 'changes';
export type Tone = 'plain' | 'paid' | 'accent' | 'late';

export interface ActivityItem {
  readonly id: string;
  readonly kind: ActivityKind;
  readonly icon: IconName;
  readonly tone: Tone;
  readonly title: string;
  readonly meta: string;
  readonly time: string;
}

export interface ActivityDay {
  readonly day: string;
  readonly items: readonly ActivityItem[];
}

interface Words {
  readonly kind: ActivityKind;
  readonly icon: IconName;
  readonly tone?: Tone;
  readonly title: string;
}

function describe(board: Board, entry: LogEntry): Words {
  const me = viewerOf(board)?.id;
  const short = (id: string | undefined) =>
    id === undefined ? 'someone' : firstName(nameFor(board, id));
  const by =
    entry.by.role === 'banker'
      ? board.viewer.role === 'banker'
        ? 'You'
        : bankerFirstName(board.partner)
      : entry.by.role === 'member'
        ? short(entry.by.memberId)
        : short(entry.memberId);
  const who = short(entry.memberId);
  const them = who === 'You' ? 'you' : who;
  const whose = entry.memberId === me ? 'your' : `${who}’s`;
  const slots = entry.slots?.map(String) ?? [];
  const change = (title: string, icon: IconName = 'users', tone?: Tone): Words => ({
    kind: 'changes',
    icon,
    title,
    ...(tone && { tone }),
  });

  switch (entry.type) {
    case 'record-throw':
      return {
        kind: 'throws',
        icon: 'arrow-up-right',
        title:
          entry.by.role === 'banker' && them !== 'you'
            ? `${by} recorded ${whose} throw`
            : `${by} recorded a throw`,
      };
    case 'confirm-throw':
      return {
        kind: 'throws',
        icon: 'check',
        tone: 'paid',
        title: `${by} confirmed ${whose} throw`,
      };
    case 'reject-throw':
      return { kind: 'throws', icon: 'x', tone: 'late', title: `${by} rejected ${whose} throw` };
    case 'reverse-throw':
      return {
        kind: 'throws',
        icon: 'alert',
        tone: 'late',
        title: `${by} reversed ${whose} throw`,
      };
    case 'pay-draw':
      return {
        kind: 'draws',
        icon: 'arrow-down-left',
        tone: 'paid',
        title: `${by} paid out a draw`,
      };
    case 'acknowledge-draw':
      return {
        kind: 'draws',
        icon: 'check',
        tone: 'paid',
        title: `${who} received ${who === 'You' ? 'your' : 'their'} draw`,
      };
    case 'dispute-draw':
      return {
        kind: 'draws',
        icon: 'alert',
        tone: 'late',
        title: `${who} said something’s wrong with ${who === 'You' ? 'your' : 'their'} draw`,
      };
    case 'reverse-draw':
      return { kind: 'draws', icon: 'alert', tone: 'late', title: `${by} reversed a draw` };
    case 'request-swap':
      return change(`${by} asked to swap draws`, 'shuffle', 'accent');
    case 'agree-swap':
      return change(`${by} agreed to a swap`, 'shuffle', 'accent');
    case 'decline-swap':
      return change(`${by} declined a swap`, 'shuffle');
    case 'approve-swap':
      return change(`${by} approved a swap`, 'shuffle', 'paid');
    case 'mark-default':
      return change(`${by} marked ${them} in default`, 'alert', 'late');
    case 'replace-member':
      return change(`${who} took over a slot`, 'users');
    case 'add-member':
      return change(`${by} added ${them}`, 'user-plus');
    case 'request-join':
      return change(`${who} asked to join`, 'user-plus');
    case 'approve-join':
      return change(`${by} approved ${them}`, 'check', 'paid');
    case 'remove-member':
      return change(`${by} removed a member`, 'users');
    case 'trust-member':
      return change(`${by} vouched for ${them}`, 'users');
    case 'accept-terms':
      return change(`${who} accepted the terms`, 'check', 'paid');
    case 'update-terms':
      return change(`${by} changed the terms`, 'alert', 'accent');
    case 'change-terms':
      return change(
        entry.period === undefined ? `${by} renamed the partner` : `${by} changed the terms`,
        'alert',
        'accent',
      );
    case 'change-order':
      return change(`${by} changed the draw order`, 'shuffle', 'accent');
    case 'update-member':
      return change(`${by} updated ${whose} details`, 'user');
    case 'move-slot':
      return change(`${by} moved slot ${slots.join(' to slot ')}`, 'shuffle');
    case 'pair-halves':
      return change(`${by} paired two half hands`, 'users');
    case 'sort-slots':
      return change(`${by} sorted the draw order`, 'shuffle');
    case 'ballot':
      return change(`${by} ran a ballot for the draw order`, 'shuffle', 'accent');
    case 'start':
      return change(`${by} started the partner`, 'check', 'paid');
    case 'pause':
      return change(`${by} paused the partner`, 'alert', 'late');
    case 'resume':
      return change(`${by} started the partner again`, 'check', 'paid');
    case 'make-spare-key':
      return change(`${by} made a spare banker key`, 'key');
    case 'approve-banker-key':
      return change(`${by} agreed to a new banker key`, 'key', 'accent');
    case 'stop-banker-key':
      return change(`${by} stopped a request for a new banker key`, 'key', 'late');
    case 'new-banker-key':
      return change('A new banker key was made. The old one stopped working', 'key', 'accent');
    case 'delete-phone':
      return change(`${by} deleted ${whose} phone number`, 'lock');
    case 'delete-name':
      return change(`${by} deleted ${whose} details`, 'lock');
    case 'cancel':
      return change(`${by} cancelled the partner`, 'x', 'late');
    default:
      // A newer version of the app wrote this, and this page has been open since before it.
      return change('Something changed. Open the app again to see what');
  }
}

function changeText({ field, from, to }: TermsChange): string {
  switch (field) {
    case 'name':
      return `${String(from)} is now ${String(to)}`;
    case 'dueDay':
      return `throw due ${ordinal(Number(from))} → ${ordinal(Number(to))}`;
    case 'drawDay':
      return `draw ${ordinal(Number(from))} → ${ordinal(Number(to))}`;
    case 'graceDays':
      return `grace ${String(from)} → ${plural(Number(to), 'day')}`;
  }
}

/** Who moved and to which month. A long list is cut short, since the schedule shows them all. */
function movesText(board: Board, moves: readonly SlotMove[]): string {
  const { terms } = board.partner;
  const most = moves.length > 4 ? 3 : 4;
  const shown = moves
    .slice(0, most)
    .map(
      ({ memberId, from, to }) =>
        `${firstName(nameFor(board, memberId))} ${periodMonth(terms, from)} → ${periodMonth(terms, to)}`,
    );
  const left = moves.length - shown.length;
  return [...shown, left > 0 && `${String(left)} more`].filter(Boolean).join(', ');
}

function metaOf(board: Board, entry: LogEntry): string {
  const parts = [
    entry.period !== undefined &&
      `${entry.changes ? 'From ' : ''}${periodMonth(board.partner.terms, entry.period)}`,
    ...(entry.changes?.map(changeText) ?? []),
    entry.moves && movesText(board, entry.moves),
    entry.amountMinor !== undefined && formatMoney(entry.amountMinor),
    entry.type.endsWith('swap') && entry.slots && `Slot ${entry.slots.join(' ↔ ')}`,
    entry.seed !== undefined && `Ballot number ${String(entry.seed)}`,
    entry.reason,
  ];
  return parts.filter(Boolean).join(' · ');
}

function dayName(date: PlainDate, today: PlainDate): string {
  if (date === today) return 'Today';
  return date === addDays(today, -1) ? 'Yesterday' : formatDate(date, 'full');
}

const itemOf = (board: Board, entry: LogEntry): ActivityItem => {
  const { tone = 'plain', ...words } = describe(board, entry);
  return {
    id: entry.id,
    tone,
    ...words,
    meta: metaOf(board, entry),
    time: formatTime(entry.at),
  };
};

/** The last few things that happened, across every partner on this device. */
export function recentActivity(
  boards: readonly Board[],
  today: PlainDate,
  count: number,
): readonly ActivityItem[] {
  return boards
    .flatMap((board) => board.partner.log.slice(-count).map((entry) => ({ board, entry })))
    .sort((a, b) => b.entry.at.localeCompare(a.entry.at))
    .slice(0, count)
    .map(({ board, entry }) => {
      const item = itemOf(board, entry);
      const date = jamaicaDate(entry.at);
      return {
        ...item,
        id: `${board.partnerCode}-${item.id}`,
        meta: [board.partner.terms.name, item.meta].filter(Boolean).join(' · '),
        time:
          date === today
            ? item.time
            : date === addDays(today, -1)
              ? 'Yesterday'
              : formatDate(date, 'day-month'),
      };
    });
}

/** Everything that happened, newest first, grouped by day. */
export function activityDays(
  board: Board,
  filter: ActivityKind | 'all',
  today: PlainDate,
): ActivityDay[] {
  const days = new Map<string, ActivityItem[]>();
  for (const entry of [...board.partner.log].reverse()) {
    const item = itemOf(board, entry);
    if (filter !== 'all' && item.kind !== filter) continue;
    const day = dayName(jamaicaDate(entry.at), today);
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return [...days].map(([day, items]) => ({ day, items }));
}
