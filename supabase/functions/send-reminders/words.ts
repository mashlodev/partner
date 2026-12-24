/** One thing to tell one phone, as take_notices in the database returns it. */
export interface Notice {
  /** What marks it as sent to this phone. */
  readonly key: string;
  readonly kind: string;
  readonly partnerCode: string;
  readonly partner: string;
  readonly isBanker: boolean;
  readonly amountMinor?: number;
  readonly day?: string;
  readonly count?: number;
  readonly address: {
    readonly endpoint: string;
    readonly keys: { readonly p256dh: string; readonly auth: string };
  };
}

export interface Message {
  readonly title: string;
  readonly body: string;
  /** Where a tap goes, after the app's own address. */
  readonly path: string;
}

const money = (minor = 0) =>
  `J$${(minor / 100).toLocaleString('en-US', {
    minimumFractionDigits: minor % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
const date = (day = '') =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
    .format(new Date(`${day}T00:00:00Z`))
    .replace(',', '');

/**
 * What a reminder says. It can show on a locked screen, so it never names another member. Kinds
 * this doesn't know, from a newer database, are left out.
 */
export function wordsFor(notice: Notice): Message | null {
  const { kind, partner: title, partnerCode, amountMinor, day, count = 0 } = notice;
  const amount = money(amountMinor);
  const at = (page = '') => `#/p/${partnerCode}${page}`;
  switch (kind) {
    case 'throw-soon':
      return { title, body: `Your ${amount} throw is due ${date(day)}.`, path: at('/throw') };
    case 'throw-today':
      return { title, body: `Your ${amount} throw is due today.`, path: at('/throw') };
    case 'throw-grace':
      return {
        title,
        body: `Your ${amount} throw was due ${date(day)}. You’re in the grace days, so throw it soon.`,
        path: at('/throw'),
      };
    case 'throw-late':
      return {
        title,
        body: `Your ${amount} throw is late. It was due ${date(day)}.`,
        path: at('/throw'),
      };
    case 'draw-next':
      return { title, body: `Your draw is next, on ${date(day)}.`, path: at() };
    case 'throw-waiting':
      return {
        title,
        body: `A ${amount} throw is waiting for you to confirm it.`,
        path: at('/board'),
      };
    case 'members-late':
      return {
        title,
        body: `${count === 1 ? '1 member is' : `${String(count)} members are`} late, owing ${amount}.`,
        path: at('/board'),
      };
    case 'pot-complete':
      return { title, body: `The pot is complete: ${amount}.`, path: at('/pay') };
    case 'draw-today':
      return {
        title,
        body: `The draw was set for ${date(day)} and isn’t paid out yet.`,
        path: at('/pay'),
      };
    case 'key-request':
      return {
        title,
        body: notice.isBanker
          ? 'Someone asked for a new banker key. If it wasn’t you, open the app and stop it.'
          : 'Someone asked for a new banker key. Call your banker before you approve it.',
        path: at(),
      };
    default:
      return null;
  }
}
