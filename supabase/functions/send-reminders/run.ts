import { type Message, type Notice, wordsFor } from './words.ts';

export interface Tools {
  /** Calls a database function. */
  readonly call: (name: string, values: object) => Promise<unknown>;
  /** Sends one message and says what the phone's company answered. */
  readonly send: (address: Notice['address'], message: Message) => Promise<number>;
  readonly pause: (ms: number) => Promise<void>;
}

/** Enough at once to be quick, few enough not to be turned away. */
const AT_ONCE = 20;
const MOST = 500;
/** What companies answer for a phone that has turned reminders off. */
const GONE = [404, 410];

/** Sends everything that is due. Returns counts only: no names, codes or addresses (NFR-62). */
export async function run({ call, send, pause }: Tools) {
  const counts = { sent: 0, failed: 0, gone: 0 };
  const again: Pick<Notice, 'partnerCode' | 'key'>[] = [];
  for (;;) {
    const notices = (await call('take_notices', { p_most: MOST })) as readonly Notice[];
    const gone: string[] = [];

    const one = async ({ address, ...notice }: Notice) => {
      const message = wordsFor({ address, ...notice });
      if (!message) return;
      // A company that is busy usually isn't a second later.
      for (const wait of [0, 1_000, 3_000]) {
        if (wait > 0) await pause(wait);
        const status = await send(address, message).catch(() => 0);
        if (status >= 200 && status < 300) {
          counts.sent++;
          return;
        }
        if (GONE.includes(status)) {
          counts.gone++;
          gone.push(address.endpoint);
          return;
        }
        // The message itself was refused, so sending it again won't help.
        if (status >= 400 && status < 500 && status !== 429) {
          counts.failed++;
          return;
        }
      }
      counts.failed++;
      again.push({ partnerCode: notice.partnerCode, key: notice.key });
    };
    for (let i = 0; i < notices.length; i += AT_ONCE)
      await Promise.all(notices.slice(i, i + AT_ONCE).map(one));

    if (gone.length > 0) await call('drop_push', { p_endpoints: gone });
    if (notices.length < MOST) break;
  }
  // Only now, or this run would take the same ones again. The next one is ten minutes away.
  if (again.length > 0) await call('return_notices', { p_notices: again });
  return counts;
}
