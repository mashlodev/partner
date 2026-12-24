import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import { OFFICE_TERMS } from '../../src/core/sample/officePartner';
import { createPartner } from '../../src/core/reducer';
import { pool, value } from './database';

afterAll(async () => {
  await pool.end();
});

/** A partner whose every hand so far is in, loaded straight into the database. */
async function load(hands: number, periods: number) {
  const banker = { id: 'm1', name: 'Member 1', halves: 2 };
  const now = '2026-09-01T12:00:00.000Z';
  const created = createPartner({ ...OFFICE_TERMS, nHands: hands }, banker, now);
  if ('error' in created) throw new Error(created.error.code);
  const ids = Array.from({ length: hands }, (_, i) => `m${i + 1}`);
  const throws = Array.from({ length: periods }, (_, p) =>
    ids.map((memberId) => ({
      id: `${memberId}-${p + 1}`,
      memberId,
      period: p + 1,
      amountMinor: 1_000_000,
      method: 'cash',
      paidOn: '2026-09-28',
      enteredBy: 'member',
      status: 'confirmed',
      decidedAt: now,
    })),
  ).flat();
  const partner = {
    ...created.state,
    status: 'active',
    members: ids.map((id) => ({ ...created.state.members[0], id, isBanker: id === 'm1' })),
    slots: ids.map((memberId, i) => ({ position: i + 1, shares: [{ memberId, halves: 2 }] })),
    throws,
    log: throws.flatMap(({ id, memberId, period, amountMinor }) =>
      (['record-throw', 'confirm-throw'] as const).map((type) => ({
        id: type === 'record-throw' ? id : `c-${id}`,
        at: now,
        by: { role: 'banker' },
        type,
        memberId,
        period,
        amountMinor,
      })),
    ),
  };
  const code = `SPD${randomUUID().toUpperCase().replace(/[01-]/g, '').slice(0, 4)}`;
  const codes = [{ memberId: 'm2', code: 'SPEED2', issuedAt: now, phones: [] }];
  await pool.query('select app_test.seed($1, $2, $3, $4)', [
    code,
    'SPEEDSPEED22',
    partner,
    JSON.stringify(codes),
  ]);
  // The hashes a real partner has: seeding uses quicker ones.
  await pool.query(
    `with salt as (select extensions.gen_salt('bf', 10) as salt)
     update app.partners set code_salt = salt,
       banker_key_hash = extensions.crypt('SPEEDSPEED22', salt) from salt where partner_code = $1`,
    [code],
  );
  return code;
}

// NFR-40: 95 in 100 answers in under 300 ms. This is the database's share of it.
it.each([
  ['12 hands, finished', 12, 12, 150],
  ['100 hands, a year in', 100, 12, 300],
])('answers quickly with %s', async (_, hands, periods, limit) => {
  const code = await load(hands, periods);
  const times: number[] = [];
  let size = 0;
  for (let i = 0; i < 20; i++) {
    const before = performance.now();
    size = JSON.stringify(
      await value('select public.get_board($1, $2, null, $3)', ['speed', code, 'SPEEDSPEED22']),
    ).length;
    times.push(performance.now() - before);
  }
  times.sort((a, b) => a - b);
  console.log(
    `${hands} hands: median ${times[10]?.toFixed(0)} ms, slowest ${times[19]?.toFixed(0)} ms, ${Math.round(size / 1000)} KB`,
  );
  expect(times[18]).toBeLessThan(limit);
});
