import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import { bigPartner } from '../../src/core/sample/bigPartner';
import { pool, value } from './database';

afterAll(async () => {
  await pool.end();
});

/** A partner with months of records, loaded straight into the database. */
async function load(hands: number, periods: number) {
  const now = '2026-09-01T12:00:00.000Z';
  const partner = bigPartner(hands, periods);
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
// `npm run test:db` runs this file by itself, or it would time the other tests as well.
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
