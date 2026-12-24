import { describe, expect, it, vi } from 'vitest';
import { run } from './run';
import { type Notice, wordsFor } from './words';

const notice = (n: number, change: Partial<Notice> = {}): Notice => ({
  key: `throw-today:4:devon#${String(n)}`,
  kind: 'throw-today',
  partnerCode: 'OFC4M8T',
  partner: 'Office Partner',
  isBanker: false,
  amountMinor: 1_000_000,
  day: '2026-12-28',
  address: { endpoint: `https://push/${String(n)}`, keys: { p256dh: 'p', auth: 'a' } },
  ...change,
});

describe('the words', () => {
  it.each([
    ['throw-soon', 'Your J$10,000 throw is due Mon 28 Dec.'],
    ['throw-today', 'Your J$10,000 throw is due today.'],
    ['throw-late', 'Your J$10,000 throw is late. It was due Mon 28 Dec.'],
    ['draw-next', 'Your draw is next, on Mon 28 Dec.'],
    ['pot-complete', 'The pot is complete: J$10,000.'],
  ])('say what to do for %s', (kind, body) => {
    expect(wordsFor(notice(1, { kind }))).toMatchObject({ title: 'Office Partner', body });
  });
  it('show cents only when there are some, and count members', () => {
    expect(wordsFor(notice(1, { amountMinor: 1_000_050 }))?.body).toContain('J$10,000.50');
    expect(wordsFor(notice(1, { kind: 'members-late', count: 1 }))?.body).toMatch(/^1 member is/);
    expect(wordsFor(notice(1, { kind: 'members-late', count: 3 }))?.body).toMatch(/^3 members are/);
  });
  it('leave out kinds they don’t know', () => {
    expect(wordsFor(notice(1, { kind: 'something-new' }))).toBeNull();
  });
});

describe('sending', () => {
  const pause = () => Promise.resolve();
  const database = (notices: Notice[]) => {
    const rounds = [notices];
    return vi.fn<(name: string, values: object) => Promise<unknown>>((name) =>
      Promise.resolve(name === 'take_notices' ? (rounds.shift() ?? []) : null),
    );
  };

  it('tries again when a company is busy, and gives up on a bad request at once', async () => {
    const answers: Record<string, number[]> = {
      'https://push/1': [429, 201],
      'https://push/2': [500, 0, 503],
      'https://push/3': [400],
    };
    const send = vi.fn((address: Notice['address']) => {
      const status = answers[address.endpoint]?.shift() ?? -1;
      return status === 0 ? Promise.reject(new Error('offline')) : Promise.resolve(status);
    });
    const call = database([notice(1), notice(2), notice(3)]);
    expect(await run({ call, send, pause })).toEqual({ sent: 1, failed: 2, gone: 0 });
    expect(send).toHaveBeenCalledTimes(6);
    // Only the one that couldn't be reached goes back for the next run.
    expect(call).toHaveBeenLastCalledWith('return_notices', {
      p_notices: [{ partnerCode: 'OFC4M8T', key: 'throw-today:4:devon#2' }],
    });
  });

  it('forgets phones that turned reminders off', async () => {
    const call = database([notice(1), notice(2)]);
    const send = (address: Notice['address']) =>
      Promise.resolve(address.endpoint.endsWith('1') ? 410 : 201);
    expect(await run({ call, send, pause })).toEqual({ sent: 1, failed: 0, gone: 1 });
    expect(call).toHaveBeenLastCalledWith('drop_push', { p_endpoints: ['https://push/1'] });
  });
});
