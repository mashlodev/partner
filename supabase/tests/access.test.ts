import { afterAll, describe, expect, it } from 'vitest';
import { OFFICE_TERMS } from '../../src/core/sample/officePartner';
import type { EventBody } from '../../src/core/types';
import type { Board } from '../../src/shell/dataPort';
import { API_URL, PUBLIC_KEY, call, errorOf, pool, rows, value } from './database';

afterAll(async () => {
  await pool.end();
});

const FUNCTIONS = [
  'answer_key_request',
  'ask_for_key',
  'collect_key',
  'create_partner',
  'get_board',
  'identify',
  'make_spare_key',
  'preview_partner',
  'request_join',
  'reset_member_code',
  'send_event',
  'set_push',
  'use_spare_key',
];
const tables = async () =>
  (
    await rows<{ name: string }>("select tablename as name from pg_tables where schemaname = 'app'")
  ).map((t) => t.name);
/** Gives up its place in the queue quickly, so it never blocks the tests running beside it. */
async function truncate(table: string): Promise<string> {
  for (let tries = 0; ; tries++) {
    const code = await errorOf(`set lock_timeout = '50ms'; truncate app.${table} cascade`);
    if (code !== '55P03' || tries === 200) return code;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
let n = 0;
const id = () => `access-${process.pid}-${Date.now()}-${++n}`;

async function partner() {
  const phone = id();
  const made = await call<{ partnerCode: string; bankerKey: string }>('create_partner', {
    p_device: phone,
    p_id: id(),
    p_terms: { ...OFFICE_TERMS, nHands: 2 },
    p_banker: { name: 'Marcia Brown', halves: 2 },
  });
  const banker = {
    p_device: phone,
    p_partner_code: made.partnerCode,
    p_banker_key: made.bankerKey,
  };
  const send = (who: Record<string, unknown>, event: EventBody) =>
    call<{ board: Board; memberCode?: string }>('send_event', {
      ...who,
      p_id: id(),
      p_event: event,
    });
  const added = await send(banker, {
    type: 'add-member',
    memberId: 'devon',
    name: 'Devon Edwards',
    phone: '876-555-0142',
    halves: 2,
    hasApp: true,
  });
  const devon = {
    p_device: id(),
    p_partner_code: made.partnerCode,
    p_member_code: added.memberCode ?? '',
  };
  const key = await value<string>('select id from app.partners where partner_code = $1', [
    made.partnerCode,
  ]);
  return { ...made, banker, devon, send, id: key };
}

describe('the public key', () => {
  it('can’t read, write or see any table', async () => {
    const names = await tables();
    expect(names.length).toBeGreaterThan(14);
    for (const role of ['anon', 'authenticated'])
      for (const name of names)
        for (const right of ['select', 'insert', 'update', 'delete', 'truncate'])
          expect(
            await value('select has_table_privilege($1, $2, $3)', [role, `app.${name}`, right]),
            `${role} ${right} ${name}`,
          ).toBe(false);
  });

  it('would still see no rows if someone granted it access by mistake', async () => {
    await partner();
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('grant usage on schema app to anon');
      await client.query('grant select on all tables in schema app to anon');
      expect((await client.query('select 1 from app.partners')).rowCount).toBeGreaterThan(0);
      await client.query('set local role anon');
      for (const name of await tables())
        expect((await client.query(`select 1 from app."${name}"`)).rowCount, name).toBe(0);
    } finally {
      await client.query('rollback');
      client.release();
    }
  });

  it('can call these functions and nothing else', async () => {
    const open = await rows<{ name: string }>(`
      select p.proname as name from pg_proc p
      where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace)
        and (has_function_privilege('anon', p.oid, 'execute') and
          has_schema_privilege('anon', p.pronamespace, 'usage'))
      order by 1`);
    expect(open.map((f) => f.name)).toEqual(FUNCTIONS);
    const inside = await value<string>(`
      select count(*) from pg_proc p where p.pronamespace = 'app'::regnamespace
        and has_function_privilege('anon', p.oid, 'execute')`);
    expect(Number(inside)).toBe(0);
  });

  it('finds no tables through the web address', async () => {
    for (const [name, profile] of [
      ['partners', 'public'],
      ['partners', 'app'],
      ['member_codes', 'app'],
    ] as const) {
      const answer = await fetch(`${API_URL}/rest/v1/${name}`, {
        headers: { apikey: PUBLIC_KEY, 'accept-profile': profile },
      });
      expect(answer.status).toBeGreaterThanOrEqual(400);
    }
  });

  it('runs every function with a fixed search path, so names can’t be hijacked', async () => {
    const loose = await rows(`
      select p.proname from pg_proc p
      where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace)
        and not coalesce(p.proconfig, '{}') && array['search_path=""']`);
    expect(loose).toEqual([]);
  });
});

describe('codes', () => {
  it('are never stored as they are', async () => {
    const { partnerCode, bankerKey, devon, banker, send } = await partner();
    await call('get_board', devon);
    await send(devon, { type: 'accept-terms', memberId: 'devon' });
    for (const name of await tables()) {
      const text = await value<string | null>(
        `select string_agg(t::text, ' ') from app."${name}" t`,
      );
      for (const secret of [bankerKey, devon.p_member_code, devon.p_device, banker.p_device])
        expect(text ?? '', name).not.toContain(secret);
      if (name === 'partners') expect(text).toContain(partnerCode);
    }
  });

  it('give an error when wrong and data when right', async () => {
    const { devon, banker } = await partner();
    const wrong = { ...devon, p_member_code: 'AAAAAA' };
    expect((await call('get_board', wrong)).error?.code).toBe('CODE_NOT_RECOGNISED');
    expect((await call('identify', wrong)).error?.triesLeft).toBe(1);
    expect((await call<Board>('get_board', devon)).viewer).toEqual({
      role: 'member',
      memberId: 'devon',
    });
    expect((await call('get_board', { ...banker, p_banker_key: 'AAAAAAAAAAAA' })).error?.code).toBe(
      'CODE_NOT_RECOGNISED',
    );
    expect((await call<Board>('get_board', banker)).viewer).toEqual({ role: 'banker' });
    // A member's code is no use as a banker key, and neither is nothing at all.
    const { p_member_code: code, ...device } = devon;
    expect((await call('get_board', { ...device, p_banker_key: code })).error).toBeDefined();
    expect((await call('get_board', device)).error).toBeDefined();
  });

  it('for members are refused for everything only the banker may do', async () => {
    const { devon, send } = await partner();
    const types = await rows<{ type: string }>(
      "select type from app.event_rules where who = 'banker'",
    );
    expect(types.length).toBeGreaterThan(18);
    for (const { type } of types)
      expect(
        (await send(devon, { type, memberId: 'devon', reason: 'why' } as unknown as EventBody))
          .error,
        type,
      ).toEqual({ code: 'NOT_ALLOWED', field: 'by' });
  });
});

describe('the record', () => {
  it('can’t be changed or removed, even by the database’s owner', async () => {
    const p = await partner();
    const pay = {
      period: 1,
      amountMinor: 1_000_000,
      method: 'cash',
      paidOn: '2026-09-29',
    } as const;
    await p.send(p.banker, { type: 'start' });
    const marcia = await value<string>(
      'select id from app.members where partner_id = $1 and is_banker',
      [p.id],
    );
    for (const memberId of [marcia, 'devon'])
      expect(
        (await p.send(p.banker, { type: 'record-throw', memberId, ...pay })).error,
      ).toBeUndefined();
    const paid = await p.send(p.banker, { type: 'pay-draw', period: 1, method: 'cash' });
    const drawId = paid.board.partner.draws[0]?.id ?? '';
    await p.send(p.banker, { type: 'acknowledge-draw', drawId, memberId: marcia });
    await p.send(p.banker, { type: 'reverse-draw', drawId, reason: 'Wrong month' });

    for (const sql of [
      'update app.throws set amount_minor = 1 where partner_id = $1',
      "update app.throws set status = 'rejected' where partner_id = $1",
      'delete from app.throws where partner_id = $1',
      'update app.draws set gross_minor = 1 where partner_id = $1',
      'delete from app.draws where partner_id = $1',
      'update app.draw_payouts set amount_minor = 1 where partner_id = $1',
      'update app.draw_payouts set acknowledged_at = null where partner_id = $1',
      'delete from app.draw_payouts where partner_id = $1',
      "update app.reversals set reason = 'x' where partner_id = $1",
      'delete from app.reversals where partner_id = $1',
      "update app.audit_events set entry = '{}' where partner_id = $1",
      'delete from app.audit_events where partner_id = $1',
    ])
      expect(await errorOf(sql, [p.id]), sql).toBe('23001');
    for (const table of ['audit_events', 'throws', 'draws', 'draw_payouts', 'reversals'])
      expect(await truncate(table), table).toBe('23001');
  });

  it('shows where it was tampered with', async () => {
    const p = await partner();
    await p.send(p.banker, { type: 'move-slot', from: 1, to: 2 });
    await p.send(p.banker, { type: 'move-slot', from: 1, to: 2 });
    expect(await value('select app.broken_link($1)', [p.id])).toBeNull();
    const client = await pool.connect();
    const brokenAfter = async (sql: string) => {
      await client.query('begin');
      try {
        // Only someone who can switch the guards off gets this far, and it still shows.
        await client.query('alter table app.audit_events disable trigger user');
        await client.query(sql, [p.id]);
        const { rows: found } = await client.query('select app.broken_link($1) as at', [p.id]);
        return (found[0] as { at: number }).at;
      } finally {
        await client.query('rollback');
      }
    };
    try {
      expect(
        await brokenAfter(
          `update app.audit_events set entry = entry || '{"slots": [9, 9]}' where partner_id = $1 and seq = 3`,
        ),
      ).toBe(3);
      expect(
        await brokenAfter('delete from app.audit_events where partner_id = $1 and seq = 2'),
      ).toBe(3);
    } finally {
      client.release();
    }
  });

  it('keeps code resets without showing them in the members’ log', async () => {
    const p = await partner();
    await call('reset_member_code', { ...p.banker, p_id: id(), p_member_id: 'devon' });
    const kept = await rows<{ type: string }>(
      "select entry ->> 'type' as type from app.audit_events where partner_id = $1 order by seq",
      [p.id],
    );
    expect(kept.map((e) => e.type)).toEqual(['create-partner', 'add-member', 'reset-member-code']);
    const board = await call<Board>('get_board', p.banker);
    expect(board.partner.log.map((e) => e.type)).toEqual(['add-member']);
  });
});

it('refuses malformed requests without changing anything', async () => {
  const p = await partner();
  const count = () =>
    value<string>('select count(*) from app.audit_events where partner_id = $1', [p.id]);
  const before = await count();
  const bad: unknown[] = [
    { type: 'nonsense' },
    {},
    { type: 'sort-slots', order: 'size' },
    { type: 'ballot', pinned: [], seed: 'x' },
    { type: 'ballot', pinned: [], seed: 1, reason: 'x'.repeat(9000) },
    { type: 'add-member', memberId: 'x'.repeat(65), name: 'A', halves: 2, hasApp: true },
    { type: 'add-member', memberId: 'a', name: 'A', halves: 2 },
  ];
  for (const event of bad)
    await expect(
      p.send(p.banker, event as EventBody),
      JSON.stringify(event).slice(0, 80),
    ).rejects.toThrow();
  await expect(call('get_board', { ...p.banker, p_device: '' })).rejects.toThrow();
  expect(await count()).toBe(before);
});
