import * as fc from 'fast-check';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { periodDates } from '../../src/core/dates';
import { dueMinor, sum, throwsOf } from '../../src/core/ledger';
import { OFFICE_TERMS } from '../../src/core/sample/officePartner';
import type { EventBody, Partner } from '../../src/core/types';
import type { Board } from '../../src/shell/dataPort';
import { call, errorOf, pool, rows, value } from './database';

afterAll(async () => {
  await pool.end();
});

const address = (name: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
});

/** Three hands of J$10,000 from 30 January 2027. Due on the 28th, 3 days of grace, drawn on the 30th. */
async function partner(change: Partial<typeof OFFICE_TERMS> = {}) {
  const device = randomUUID();
  const made = await call<{ partnerCode: string; bankerKey: string }>('create_partner', {
    p_device: device,
    p_id: randomUUID(),
    p_terms: {
      ...OFFICE_TERMS,
      nHands: 3,
      startDate: '2027-01-30',
      dueDay: 28,
      drawDay: 30,
      graceDays: 3,
      ...change,
    },
    p_banker: { name: 'Marcia Brown', halves: 2 },
  });
  const banker = {
    p_device: device,
    p_partner_code: made.partnerCode,
    p_banker_key: made.bankerKey,
  };
  const send = (who: object, event: EventBody) =>
    call<{ board: Board; memberCode?: string }>('send_event', {
      ...who,
      p_id: randomUUID(),
      p_event: event,
    });
  const member = async (memberId: string) => {
    const { memberCode } = await send(banker, {
      type: 'add-member',
      memberId,
      name: memberId,
      halves: 2,
      hasApp: true,
    });
    const who = {
      p_device: randomUUID(),
      p_partner_code: made.partnerCode,
      p_member_code: memberCode ?? '',
    };
    await call('get_board', who);
    return who;
  };
  const devon = await member('devon');
  const kemar = await member('kemar');
  await send(banker, { type: 'start' });
  const id = await value<string>('select id from app.partners where partner_code = $1', [
    made.partnerCode,
  ]);
  return { ...made, id, banker, devon, kemar, send };
}
type Sample = Awaited<ReturnType<typeof partner>>;

/** What would be sent at a moment in Jamaica, without marking it. */
const due = async (p: Sample, day: string, time = '09:00') =>
  (
    await rows<{ who: string | null; kind: string; amount_minor: string | null }>(
      'select n.* from app.partners p, app.notices_for(p, $2) n where p.id = $1 order by who, kind',
      [p.id, `${day}T${time}:00-05:00`],
    )
  )
    .map((n) => `${n.who?.startsWith('banker-') ? 'marcia' : (n.who ?? 'BANKER')} ${n.kind}`)
    .sort();

const throwFor = (memberId: string): EventBody => ({
  type: 'record-throw',
  memberId,
  period: 1,
  amountMinor: 1_000_000,
  method: 'cash',
  paidOn: '2026-01-02',
});

describe('what is due', () => {
  it('uses the new days from the month after they change', async () => {
    const p = await partner();
    await p.send(p.banker, {
      type: 'change-terms',
      name: OFFICE_TERMS.name,
      dueDay: 20,
      drawDay: 30,
      graceDays: 5,
    });
    const about = async (day: string) =>
      (await due(p, day)).filter((x) => x.startsWith('devon throw'));
    // January keeps the 28th and 3 days. February has the 20th and 5 days.
    expect(await about('2027-01-20')).toEqual([]);
    expect(await about('2027-01-28')).toEqual(['devon throw-today']);
    expect(await about('2027-02-20')).toContain('devon throw-today');
    expect(await about('2027-02-25')).toContain('devon throw-grace');
    expect(await about('2027-02-26')).toContain('devon throw-late');
  });

  it('follows a month from the first reminder to the draw', async () => {
    const p = await partner();
    const everyone = (kind: string) => [`devon ${kind}`, `kemar ${kind}`, `marcia ${kind}`];
    const without = (list: string[]) => list.filter((x) => !x.includes('draw-next'));
    expect(without(await due(p, '2027-01-24'))).toEqual([]);
    expect(without(await due(p, '2027-01-25'))).toEqual(everyone('throw-soon'));
    expect(without(await due(p, '2027-01-28'))).toEqual(everyone('throw-today'));
    expect(without(await due(p, '2027-01-29'))).toEqual(everyone('throw-grace'));
    const late = await due(p, '2027-02-01');
    expect(late).toEqual(
      expect.arrayContaining([...everyone('throw-late'), 'BANKER members-late']),
    );
    // Jamaica's day starts at 5 am UTC.
    expect(without(await due(p, '2027-01-24', '23:30'))).toEqual([]);
    expect(without(await due(p, '2027-01-25', '00:30'))).toEqual(everyone('throw-soon'));
  });

  it('reminds people before the day even when it comes just after the last draw', async () => {
    // Drawn on the 28th and due on the 1st, so each period opens days before its due date.
    const p = await partner({ startDate: '2027-01-31', drawDay: 31, dueDay: 1 });
    // Until 31 January the first period is still open, and the second is due on 1 February.
    expect(await due(p, '2027-01-29')).toContain('devon throw-soon');
    expect(await due(p, '2027-01-28')).not.toContain('devon throw-soon');
  });

  it('stops asking once a throw is recorded, and tells the banker', async () => {
    const p = await partner();
    // Recorded through the core rules, so the month has to be open: it is period 1 from the start.
    await p.send(p.devon, throwFor('devon'));
    const now = await due(p, '2027-01-28');
    expect(now).not.toContain('devon throw-today');
    expect(now).toContain('kemar throw-today');
    expect(now).toContain('BANKER throw-waiting');
    for (const who of ['kemar']) await p.send(p.banker, throwFor(who));
    const { board } = await p.send(p.banker, throwFor(await bankerId(p)));
    const waiting = board.partner.throws.find((t) => t.status === 'pending')?.id ?? '';
    await p.send(p.banker, { type: 'confirm-throw', throwId: waiting });
    expect(await due(p, '2027-01-29')).toContain('BANKER pot-complete');
    expect(await due(p, '2027-01-30')).toContain('BANKER draw-today');
  });

  it('agrees with the app about due dates and what is owed', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 31 }),
        fc.integer({ min: 1, max: 31 }),
        fc.date({
          min: new Date('2026-01-01'),
          max: new Date('2029-12-31'),
          noInvalidDate: true,
        }),
        async (dueDay, drawDay, date) => {
          const terms = {
            ...OFFICE_TERMS,
            dueDay,
            drawDay,
            startDate: date.toISOString().slice(0, 10),
          };
          const ours = await value<string[]>(
            `select array_agg(app.day(app.due_date(p, n)) order by n)
             from (select (app.with_terms(null, $1)).*) p, generate_series(1, 12) n`,
            [terms],
          );
          expect(ours).toEqual(
            Array.from({ length: 12 }, (_, i) => periodDates(terms, i + 1).dueDate),
          );
        },
      ),
      { numRuns: 60 },
    );
    const p = await partner();
    const { board } = await p.send(p.devon, {
      ...throwFor('devon'),
      amountMinor: 250_000,
    } as EventBody);
    const state: Partner = board.partner;
    for (const member of state.members)
      for (const period of [1, 2, 3])
        expect(
          Number(
            await value(
              `select app.unpaid_minor(p, m, $3) from app.partners p join app.members m
               on m.partner_id = p.id where p.id = $1 and m.id = $2`,
              [p.id, member.id, period],
            ),
          ),
        ).toBe(
          dueMinor(state, member, period) -
            sum(throwsOf(state, member.id, period).map((t) => t.amountMinor)),
        );
  });
});

const bankerId = (p: Sample) =>
  value<string>('select id from app.members where partner_id = $1 and is_banker', [p.id]);

describe('sending', () => {
  beforeEach(async () => {
    // Other tests' partners must not turn up in these answers.
    await pool.query('delete from app.push');
  });
  interface Out {
    kind: string;
    isBanker: boolean;
    partnerCode: string;
    address: { endpoint: string };
  }
  /** Runs take_notices as the server's function would, at a moment in Jamaica. */
  const take = async (day: string, time = '09:00') => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query("select set_config('request.headers', $1, true)", [
        JSON.stringify({ 'x-test-clock': `${day}T${time}:00-05:00` }),
      ]);
      await client.query('set local role service_role');
      const { rows: found } = await client.query('select public.take_notices() as list');
      await client.query('commit');
      return (found[0] as { list: Out[] }).list;
    } finally {
      client.release();
    }
  };
  const short = (list: Out[]) =>
    list.map((n) => `${n.address.endpoint.split('/').at(-1)} ${n.kind}`).sort();

  it('sends each thing once, only to phones that asked, and in the daytime', async () => {
    const p = await partner();
    await call('set_push', { ...p.devon, p_address: address('devon') });
    expect(await take('2027-01-28', '07:59')).toEqual([]);
    expect(await take('2027-01-28', '21:00')).toEqual([]);
    expect(short(await take('2027-01-28'))).toEqual(['devon throw-today']);
    expect(await take('2027-01-28', '09:10')).toEqual([]);
  });

  it('gives the banker both sides, and two phones the same thing', async () => {
    const p = await partner();
    await call('set_push', { ...p.banker, p_address: address('marcia') });
    await call('set_push', { ...p.devon, p_address: address('devon') });
    const tablet = { ...p.devon, p_device: randomUUID() };
    await call('set_push', { ...tablet, p_address: address('tablet') });
    await p.send(p.kemar, throwFor('kemar'));
    expect(short(await take('2027-01-28'))).toEqual([
      'devon throw-today',
      'marcia draw-next',
      'marcia throw-today',
      'marcia throw-waiting',
      'tablet throw-today',
    ]);
  });

  it('tries again only for the phone that couldn’t be reached', async () => {
    const p = await partner();
    await call('set_push', { ...p.devon, p_address: address('devon') });
    await call('set_push', { ...p.devon, p_device: randomUUID(), p_address: address('tablet') });
    const first = await take('2027-01-28');
    expect(short(first)).toEqual(['devon throw-today', 'tablet throw-today']);
    const failed = first.filter((n) => n.address.endpoint.endsWith('tablet'));
    await pool.query('select public.return_notices($1)', [JSON.stringify(failed)]);
    expect(short(await take('2027-01-28', '09:10'))).toEqual(['tablet throw-today']);
  });

  it('tells a phone that opened a member’s place and the banker’s about both', async () => {
    const p = await partner();
    const asDevon = { ...p.devon, p_device: p.banker.p_device };
    for (const who of [asDevon, p.banker])
      expect(await call('set_push', { ...who, p_address: address('shared') })).toEqual({
        on: true,
      });
    await p.send(p.kemar, throwFor('kemar'));
    expect(short(await take('2027-01-28'))).toEqual([
      'shared draw-next',
      'shared throw-today',
      'shared throw-today',
      'shared throw-waiting',
    ]);
    await call('set_push', { ...asDevon, p_address: null });
    expect(await value('select count(*) from app.push where partner_id = $1', [p.id])).toBe('0');
  });

  it('stops when it is turned off, the code is reset, the key is replaced or the name goes', async () => {
    const p = await partner();
    const count = async () =>
      Number(await value('select count(*) from app.push where partner_id = $1', [p.id]));
    await call('set_push', { ...p.devon, p_address: address('devon') });
    await call('set_push', { ...p.devon, p_address: null });
    expect(await count()).toBe(0);

    await call('set_push', { ...p.kemar, p_address: address('kemar') });
    await call('reset_member_code', { ...p.banker, p_id: randomUUID(), p_member_id: 'kemar' });
    await call('set_push', { ...p.banker, p_address: address('marcia') });
    const { spareKey } = await call<{ spareKey: string }>('make_spare_key', {
      ...p.banker,
      p_id: randomUUID(),
    });
    await call('use_spare_key', {
      p_device: randomUUID(),
      p_partner_code: p.partnerCode,
      p_id: randomUUID(),
      p_spare_key: spareKey,
    });
    expect(await count()).toBe(0);
    expect(await take('2027-01-28')).toEqual([]);

    await call('set_push', { ...p.devon, p_address: address('devon') });
    const before = await count();
    await pool.query(
      "update app.members set name = 'Former member 2' where partner_id = $1 and id = 'devon'",
      [p.id],
    );
    expect(await count()).toBe(before - 1);
  });

  it('forgets an address when told to', async () => {
    const p = await partner();
    await call('set_push', { ...p.devon, p_address: address('gone') });
    await pool.query('select public.drop_push($1)', [[address('gone').endpoint]]);
    expect(await value('select count(*) from app.push where partner_id = $1', [p.id])).toBe('0');
  });

  it('refuses addresses that aren’t a phone company’s, and phones can’t read the list', async () => {
    const p = await partner();
    for (const endpoint of [
      'http://fcm.googleapis.com/x',
      'https://example.com/x',
      'https://fcm.googleapis.com.example.com/x',
      'https://example.com/https://fcm.googleapis.com/',
      'http://127.0.0.1:54321/x',
    ])
      await expect(
        call('set_push', { ...p.devon, p_address: { ...address('x'), endpoint } }),
        endpoint,
      ).rejects.toThrow();
    for (const sql of [
      'select public.take_notices()',
      "select public.drop_push('{}')",
      "select public.return_notices('[]')",
    ])
      expect(await errorOf(`set role anon; ${sql}`), sql).toBe('42501');
    await pool.query('reset role');
  });
});

it('refuses a spare key to a phone whose banker key is replaced at the same moment', async () => {
  const p = await partner();
  const { spareKey } = await call<{ spareKey: string }>('make_spare_key', {
    ...p.banker,
    p_id: randomUUID(),
  });
  const client = await pool.connect();
  try {
    // The key is being replaced while the old phone asks for another spare.
    await client.query('begin');
    await client.query('select public.use_spare_key($1, $2, $3, $4)', [
      randomUUID(),
      p.partnerCode,
      randomUUID(),
      spareKey,
    ]);
    const asking = call('make_spare_key', { ...p.banker, p_id: randomUUID() }).then(
      (answer) => JSON.stringify(answer),
      String,
    );
    await new Promise((resolve) => setTimeout(resolve, 500));
    await client.query('commit');
    expect(await asking).toContain('CODE_RESET');
  } finally {
    client.release();
  }
  expect(await value('select count(*) from app.spare_keys where partner_id = $1', [p.id])).toBe(
    '0',
  );
});
