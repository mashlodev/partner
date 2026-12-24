import { Pool } from 'pg';

/**
 * Lets each test set the server's clock with a header. This is only ever added to the local
 * database: the migrations always use the real time.
 */
export default async function setup() {
  const pool = new Pool({
    connectionString: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  });
  await pool.query(`
    create schema if not exists app_test;
create or replace function app.clock() returns timestamptz
    language sql stable set search_path = '' as $$
      select date_trunc('milliseconds', coalesce((
        nullif(current_setting('request.headers', true), '')::json ->> 'x-test-clock'
      )::timestamptz, now()))
    $$;

    -- Sends one event and returns the partner after it, all in one round trip.
    create or replace function app_test.step(partner uuid, actor jsonb, id text, event jsonb, at timestamptz)
    returns jsonb language plpgsql as $$
    declare
      problem text;
      field text;
    begin
      begin
        perform app.apply_event(partner, actor, id, event, at);
      exception when sqlstate 'PRDNA' then
        get stacked diagnostics problem = message_text, field = pg_exception_detail;
        return jsonb_build_object('error', jsonb_build_object('code', problem, 'field', field));
      end;
      return (select app.partner_json(p, null) from app.partners p where p.id = partner);
    end $$;

    -- Loads a partner as it is, history included. Slow hashes use their quickest setting here.
    create or replace function app_test.seed(code text, banker_key text, partner jsonb, codes jsonb)
    returns void language plpgsql as $$
    declare
      p app.partners;
      item jsonb;
      place int;
    begin
      p := app.with_terms(p, partner -> 'terms');
      p.id := gen_random_uuid();
      p.partner_code := code;
      p.code_salt := extensions.gen_salt('bf', 4);
      p.banker_key_hash := extensions.crypt(banker_key, p.code_salt);
      p.status := partner ->> 'status';
      p.created_at := now();
      insert into app.partners select p.*;
      insert into app.members (partner_id, id, name, phone, halves, has_app, is_banker, status,
          added_by, joined_at, partners_completed, trusted_by_banker, preferred_period,
          terms_accepted_at, from_period, to_period)
        select p.id, m ->> 'id', m ->> 'name', m ->> 'phone', (m -> 'halves')::int,
          (m -> 'hasApp')::boolean, (m -> 'isBanker')::boolean, m ->> 'status', m ->> 'addedBy',
          (m ->> 'joinedAt')::timestamptz, (m -> 'partnersCompleted')::int,
          (m -> 'trustedByBanker')::boolean, (m ->> 'preferredPeriod')::int,
          (m ->> 'termsAcceptedAt')::timestamptz, (m -> 'fromPeriod')::int, (m ->> 'toPeriod')::int
        from jsonb_array_elements(partner -> 'members') with ordinality as x (m, ord) order by ord;
      insert into app.slot_shares
        select p.id, (s -> 'position')::int, ord, x ->> 'memberId', (x -> 'halves')::int
        from jsonb_array_elements(partner -> 'slots') as s,
          jsonb_array_elements(s -> 'shares') with ordinality as y (x, ord);
      insert into app.throws (partner_id, id, member_id, period, amount_minor, method, paid_on, ref,
          entered_by, status, decided_at, reason)
        select p.id, t ->> 'id', t ->> 'memberId', (t -> 'period')::int,
          (t -> 'amountMinor')::bigint, t ->> 'method', (t ->> 'paidOn')::date, t ->> 'ref',
          t ->> 'enteredBy', t ->> 'status', (t ->> 'decidedAt')::timestamptz, t ->> 'reason'
        from jsonb_array_elements(partner -> 'throws') with ordinality as x (t, ord) order by ord;
      insert into app.draws (partner_id, id, period, gross_minor, fee_minor, method, ref, paid_at,
          short_reason)
        select p.id, d ->> 'id', (d -> 'period')::int, (d -> 'grossMinor')::bigint,
          (d -> 'feeMinor')::bigint, d ->> 'method', d ->> 'ref', (d ->> 'paidAt')::timestamptz,
          d ->> 'shortReason'
        from jsonb_array_elements(partner -> 'draws') with ordinality as x (d, ord) order by ord;
      insert into app.draw_payouts
        select p.id, d ->> 'id', ord, o ->> 'memberId', (o -> 'amountMinor')::bigint,
          (o ->> 'acknowledgedAt')::timestamptz, o ->> 'problem'
        from jsonb_array_elements(partner -> 'draws') as d,
          jsonb_array_elements(d -> 'payouts') with ordinality as y (o, ord);
      for item in select * from jsonb_array_elements(partner -> 'log') loop
        perform app.record(p.id, item, true);
      end loop;
      for item in select * from jsonb_array_elements(codes) loop
        insert into app.member_codes (partner_id, code_hash, member_id, issued_at) values (p.id,
          extensions.crypt(item ->> 'code', p.code_salt), item ->> 'memberId',
          (item ->> 'issuedAt')::timestamptz);
        for place in 1..jsonb_array_length(item -> 'phones') loop
          insert into app.phones values (p.id, extensions.crypt(item ->> 'code', p.code_salt),
            app.peppered('device', 'sample ' || place));
        end loop;
      end loop;
    end $$;
  `);
  await pool.end();
}
